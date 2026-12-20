# -*- coding: utf-8 -*-
"""tools/reencode_audio.py

把所有「单词音 / 中文释义音」统一重编码为 32000Hz / 32kbps 单声道 MPEG-1 Layer III。

为什么是 32kHz 而不是 24kHz：体积只由码率决定（同码率下 24k 与 32k 体积一样，实测
810KB vs 808KB），但 24kHz 会落进 MPEG-2 Layer III，iOS 微信小游戏会拒播；
32kHz 是 MPEG-1 的采样率下限，兼容性最好，高频截止还比 24kHz 高（16kHz vs 12kHz）。

已经是目标规格的文件会跳过，避免二次编码损失（新生成的 p3b/p4b 就是直接 32k/32k）。

用法：
  python tools/reencode_audio.py            # 处理全部册次
  python tools/reencode_audio.py --grades g3 p5
  python tools/reencode_audio.py --dry      # 只统计，不改文件
"""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile

import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TARGET_HZ = 32000
TARGET_BR = 32            # kbps

BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
SRATES_V1 = [44100, 48000, 32000]


def _frame_len(data, i):
    """按帧头算出一帧字节数（MPEG-1 Layer III）。解析不了返回 0。"""
    br_idx = (data[i + 2] >> 4) & 0xF
    sr_idx = (data[i + 2] >> 2) & 0x3
    if br_idx == 0 or br_idx > 14 or sr_idx > 2:
        return 0
    sr = SRATES_V1[sr_idx]
    pad = (data[i + 2] >> 1) & 1
    return 144 * BITRATES_V1_L3[br_idx] * 1000 // sr + pad


def probe(path):
    """解析帧头，返回 (mpeg_version, sample_rate, bitrate)。

    ffmpeg 编码出来的 mp3 头部是 ID3v2 + 一个 Xing/Info 统计帧，那帧的码率字段
    不是真实音频码率（实测标 32k 的文件这里读出来是 40k），必须跳过它取真正的音频帧。
    """
    with open(path, 'rb') as fh:
        data = fh.read(65536)
    i = 0
    if data[:3] == b'ID3' and len(data) > 10:
        size = ((data[6] & 0x7F) << 21) | ((data[7] & 0x7F) << 14) \
            | ((data[8] & 0x7F) << 7) | (data[9] & 0x7F)
        i = 10 + size
    while i < len(data) - 4:
        if data[i] == 0xFF and (data[i + 1] & 0xE0) == 0xE0:
            layer = (data[i + 1] >> 1) & 0x3
            if layer == 1:                                  # Layer III
                if b'Xing' in data[i:i + 200] or b'Info' in data[i:i + 200]:
                    flen = _frame_len(data, i)              # 跳过统计帧
                    if flen <= 4:
                        return None, 0, 0
                    i += flen
                    continue
                ver = (data[i + 1] >> 3) & 0x3
                br_idx = (data[i + 2] >> 4) & 0xF
                sr_idx = (data[i + 2] >> 2) & 0x3
                if ver == 3 and br_idx < 15 and sr_idx < 3:  # MPEG-1
                    return ver, SRATES_V1[sr_idx], BITRATES_V1_L3[br_idx]
                return ver, 0, 0
        i += 1
    return None, 0, 0


def reencode(src, dry=False):
    ver, sr, br = probe(src)
    if ver == 3 and sr == TARGET_HZ and 0 < br <= TARGET_BR:
        return 'skip', os.path.getsize(src), os.path.getsize(src)
    if dry:
        return 'todo', os.path.getsize(src), 0
    fd, tmp = tempfile.mkstemp(suffix='.mp3')
    os.close(fd)
    try:
        subprocess.run([FF, '-hide_banner', '-loglevel', 'error', '-y', '-i', src,
                        '-ac', '1', '-ar', str(TARGET_HZ), '-c:a', 'libmp3lame',
                        '-b:a', '%dk' % TARGET_BR, tmp], check=True)
        before = os.path.getsize(src)
        shutil.move(tmp, src)
        return 'done', before, os.path.getsize(src)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--grades', nargs='*', help='仅处理指定册次（如 p3b p4b）')
    ap.add_argument('--dry', action='store_true')
    args = ap.parse_args()

    sub_root = os.path.join(ROOT, 'subpackages')
    grades = args.grades or sorted([d for d in os.listdir(sub_root)
                                    if os.path.isdir(os.path.join(sub_root, d, 'audio'))])
    tot_before = tot_after = 0
    counts = {'skip': 0, 'todo': 0, 'done': 0, 'fail': 0}
    for g in grades:
        for kind in ('words', 'cn'):
            d = os.path.join(sub_root, g, 'audio', kind)
            if not os.path.isdir(d):
                continue
            for fn in sorted(os.listdir(d)):
                if not fn.endswith('.mp3'):
                    continue
                p = os.path.join(d, fn)
                try:
                    st, a, b = reencode(p, args.dry)
                except Exception as e:                      # noqa: BLE001
                    counts['fail'] += 1
                    print('FAIL %s/%s/%s %s' % (g, kind, fn, e))
                    continue
                counts[st] += 1
                tot_before += a
                tot_after += b
    print('跳过 %d 个（已是 32k/32k）｜待转 %d｜已转 %d｜失败 %d'
          % (counts['skip'], counts['todo'], counts['done'], counts['fail']))
    if not args.dry:
        print('%.2f MiB -> %.2f MiB（%.0f%%）'
              % (tot_before / 1048576, tot_after / 1048576,
                 tot_after / tot_before * 100 if tot_before else 0))
    return 1 if counts['fail'] else 0


if __name__ == '__main__':
    sys.exit(main())
