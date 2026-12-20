# -*- coding: utf-8 -*-
# tools/gen_audio_ab.py
# 生成音频码率 A/B 试听对比：对同一个词依次给出
#   ① 原版（44.1kHz / 64kbps，现状） ② 24kHz / 48kbps ③ 24kHz / 32kbps
# 段间插 0.6 秒静音，词间也插 0.6 秒；输出 docs/audio-demo.wav（44.1kHz 单声道 16bit）
import os
import subprocess
import sys
import tempfile

import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'subpackages', 'p5', 'audio', 'words')
OUT = os.path.join(ROOT, 'docs', 'audio-demo.wav')
WORDS = ['check', 'should', 'tooth']   # /tʃ/ /ʃ/ /θ/，擦音最能听出码率差别


def run(args):
    subprocess.run([FF, '-hide_banner', '-loglevel', 'error', '-y'] + args, check=True)


def to_wav(src, dst):
    run(['-i', src, '-ar', '44100', '-ac', '1', '-c:a', 'pcm_s16le', dst])


def main():
    tmp = tempfile.mkdtemp(prefix='audio_ab_')
    sil = os.path.join(tmp, 'sil.wav')
    run(['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', '0.6', '-c:a', 'pcm_s16le', sil])

    segs = []
    for w in WORDS:
        orig = os.path.join(SRC, w + '.mp3')
        if not os.path.exists(orig):
            sys.exit('缺少源文件：' + orig)
        # ① 原版
        s1 = os.path.join(tmp, w + '_orig.wav')
        to_wav(orig, s1)
        # ② 24k / 48k
        m2 = os.path.join(tmp, w + '_24k48.mp3')
        run(['-i', orig, '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '48k', m2])
        s2 = os.path.join(tmp, w + '_24k48.wav')
        to_wav(m2, s2)
        # ③ 24k / 32k
        m3 = os.path.join(tmp, w + '_24k32.mp3')
        run(['-i', orig, '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '32k', m3])
        s3 = os.path.join(tmp, w + '_24k32.wav')
        to_wav(m3, s3)
        segs += [s1, sil, s2, sil, s3, sil]

    args = []
    for s in segs:
        args += ['-i', s]
    n = len(segs)
    filt = ''.join('[%d:a]' % i for i in range(n)) + 'concat=n=%d:v=0:a=1[out]' % n
    run(args + ['-filter_complex', filt, '-map', '[out]', '-ar', '44100', '-ac', '1',
                '-c:a', 'pcm_s16le', OUT])
    print('OK %s  %.0f KB' % (OUT, os.path.getsize(OUT) / 1024))


if __name__ == '__main__':
    main()
