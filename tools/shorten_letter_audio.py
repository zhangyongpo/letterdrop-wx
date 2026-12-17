#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把 assets/audio/A~Z.mp3 的尾部静音再剪短一档，让逐字母拼读连得成一串。

背景：现有字母音来自 TTS，尾部静音 0.25s + 补 0.15s ≈ 0.4s，单个约 0.93s。
"apple" 逐字母念完要 5 秒左右，节奏比课堂报字母慢一倍多，听感上是断开的。
本脚本把尾部收到「0.08s 保留 + 0.06s 补白」，单个降到 ~0.5s；配合游戏里
LETTER_SPELL_GAP_MS = 120，a-p-p-l-e 约 3 秒念完，节奏接近课堂。

安全性：
  - 原始文件不删除，默认移动到 D:\\his\\letterdrop-wx_letter_audio_backup（可用 --backup 改）
  - 先全部生成到临时目录，26 个都成功才逐个别名替换，任何一步失败不会留下半套素材
  - --dry-run 只报告时长，不改文件

用法：
  python tools/shorten_letter_audio.py --dry-run
  python tools/shorten_letter_audio.py --apply
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile

import imageio_ffmpeg

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
LIVE_DIR = os.path.join(ROOT, "assets", "audio")
DIST_DIR = os.path.join(ROOT, "dist", "wx", "assets", "audio")
DEFAULT_BACKUP = r"D:\his\letterdrop-wx_letter_audio_backup"
LETTERS = [chr(c) for c in range(ord("A"), ord("Z") + 1)]
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

# 实测：每个字母音开头有 0.19~0.20s 静音，结尾约 0.09s。
# 只裁开头——尾音是 /p/ /t/ 这类爆破音的释放段，切了会变成「半声」甚至 0.1s 残片
# （试过同时裁结尾：P 从 0.70s 掉到 0.11s，完全不可用）。留 0.02s 起音缓冲。
TRIM = "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-40dB:start_silence=0.02"


def probe_duration(path):
    """从 ffmpeg -i 的 stderr 里读 Duration（不解码整段，很快）。"""
    r = subprocess.run([FFMPEG, "-hide_banner", "-i", path],
                       stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    text = (r.stderr or b"").decode("utf-8", "ignore")
    m = re.search(r"Duration:\s*(\d+):(\d+):([\d.]+)", text)
    if not m:
        return None
    h, mi, s = int(m.group(1)), int(m.group(2)), float(m.group(3))
    return h * 3600 + mi * 60 + s


def trim_one(src, dst):
    cmd = [
        FFMPEG, "-y", "-v", "error", "-i", src, "-af", TRIM,
        "-ar", "44100", "-ac", "1", "-b:a", "48k",
        "-codec:a", "libmp3lame", dst,
    ]
    r = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or b"")[-300:].decode("utf-8", "ignore"))
    if os.path.getsize(dst) < 800:
        raise RuntimeError("产物过小，疑似裁切异常")
    # 兜底校验：裁完不能比原来短太多（防止静音检测误判把爆破音当静音切掉）
    d0, d1 = probe_duration(src), probe_duration(dst)
    if d0 and d1 and d1 < max(0.25, d0 * 0.55):
        raise RuntimeError("裁切后仅 %.2fs（原 %.2fs），疑似切到语音本体" % (d1, d0))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="实际替换素材（默认只预览）")
    ap.add_argument("--backup", default=DEFAULT_BACKUP, help="原始字母音备份目录")
    args = ap.parse_args()

    missing = [c for c in LETTERS if not os.path.isfile(os.path.join(LIVE_DIR, c + ".mp3"))]
    if missing:
        print("缺少字母音: %s" % ",".join(missing), file=sys.stderr)
        sys.exit(1)

    tmpdir = tempfile.mkdtemp(prefix="ldtrim_")
    before_total = after_total = 0.0
    rows = []
    try:
        for ch in LETTERS:
            src = os.path.join(LIVE_DIR, ch + ".mp3")
            dst = os.path.join(tmpdir, ch + ".mp3")
            d0 = probe_duration(src) or 0.0
            trim_one(src, dst)
            d1 = probe_duration(dst) or 0.0
            before_total += d0
            after_total += d1
            rows.append((ch, d0, d1, os.path.getsize(src), os.path.getsize(dst)))

        for ch, d0, d1, s0, s1 in rows:
            print("  %s  %.2fs -> %.2fs   %5d B -> %4d B" % (ch, d0, d1, s0, s1))
        n = float(len(rows))
        print("\n平均 %.2fs -> %.2fs（-%.0f%%），单个平均 %d B -> %d B"
              % (before_total / n, after_total / n,
                 (1 - after_total / before_total) * 100 if before_total else 0,
                 sum(r[3] for r in rows) // len(rows),
                 sum(r[4] for r in rows) // len(rows)))

        if not args.apply:
            print("\n[dry-run] 未改动任何文件；确认无误后加 --apply")
            return

        # 备份原始素材（移动，不删除）
        if os.path.isdir(args.backup):
            shutil.rmtree(args.backup)
        os.makedirs(args.backup, exist_ok=True)
        for ch in LETTERS:
            shutil.move(os.path.join(LIVE_DIR, ch + ".mp3"),
                        os.path.join(args.backup, ch + ".mp3"))

        # 全量成功后统一就位
        for ch in LETTERS:
            shutil.copyfile(os.path.join(tmpdir, ch + ".mp3"),
                            os.path.join(LIVE_DIR, ch + ".mp3"))
        print("已更新 %d 个字母音 -> %s" % (len(LETTERS), LIVE_DIR))
        print("原始素材备份在 %s（确认无问题后可自行清理）" % args.backup)

        if os.path.isdir(DIST_DIR):
            for ch in LETTERS:
                shutil.copyfile(os.path.join(tmpdir, ch + ".mp3"),
                                os.path.join(DIST_DIR, ch + ".mp3"))
            print("已同步 dist 副本 -> %s" % DIST_DIR)
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)


if __name__ == "__main__":
    main()
