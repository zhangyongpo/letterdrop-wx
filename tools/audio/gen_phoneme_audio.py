# Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
# tools/audio/gen_phoneme_audio.py
#
# 用开源 TTS 批量合成 56 条音图音 -> assets/audio/phonemes/<块>.mp3
#
# 为什么不用「念字母串」的 TTS：让 TTS 读 ir 会读成 "I R"，读 ea 会读成 "E A"。
# 这里走音素级合成：先给出每个音图的 IPA（正确读音），再让 Piper 只合成这几个音素，
# 所以 ir 得到的就是 /ɜːr/，不会变成两个字母名。
#
# 引擎：Piper（MIT）+ en_US-amy-medium（rhasspy/piper-voices，CC-BY-4.0，需署名）
#   pip install piper-tts soundfile lameenc numpy scipy
#   模型：https://hf-mirror.com/rhasspy/piper-voices/resolve/main/en/en_US/amy/medium/en_US-amy-medium.onnx(.json)
#
# 用法：
#   python tools/audio/gen_phoneme_audio.py                        # 全部 56 条
#   python tools/audio/gen_phoneme_audio.py --only ir,sh,ea        # 只做几条
#   python tools/audio/gen_phoneme_audio.py --dry                  # 不合成，只查 IPA 符号是否都在模型里
#   默认模型路径 D:\his\tts\amy.onnx，可用 --model / --config 改。
#
# 输出规格与全库一致：MPEG-1 Layer3 / 44100Hz / 单声道 / 64kbps（iOS 拒播 MPEG-2）。
# 处理链：合成 → 裁掉首尾静音（留 15ms 余量）→ 峰值归一到 -1.5dBFS → 22050→44100 → mp3。

import argparse
import json
import os
import re
import subprocess
import sys
import wave

import numpy as np

sys.stdout.reconfigure(encoding="utf-8")

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "assets", "audio", "phonemes")
LIST_JS = os.path.join(ROOT, "data", "phoneme_list.js")

# 音图 -> IPA（espeak/Piper 的符号体系，不是国际音标严格转写，但音值一致）
# 取舍说明：
#   · 多音图（ou/ow 在 you/cousin 里另有读法）这里取出现最多的那个读音，
#     分块读只是提示发音结构，整词音仍会完整播一遍。
#   · 不发音的字母并入相邻音：mb→m、kn→n、wr→r、gh→f（laugh 那类）。
#   · 整块就是一个音节的（board/ment/tion）按音节给。
IPA = {
    # —— 美音取值：与全库词音（en-US-AriaNeural）对齐，不按英音写 ——
    "er": "ɚ",        # clever/teacher 的 -er 在美音里就是 ɚ（68 个词里绝大多数是词尾 -er）
    "ir": "ɜːɹ",
    "ur": "ɜːɹ",
    "ea": "iː",
    "ee": "iː",        # meet / tree：元音双写要自己录，不能拿字母 O 的音去念 oo
    "oo": "uː",        # look / book 在美音里多为 ʊ，但 uː 更通用；块内不区分长短
    "ore": "ɔːɹ",      # before / anymore
    "ye": "aɪ",        # goodbye 的 ye
    "ge": "dʒ",        # age / strange / village：ge 不能复用字母 G 的音
    "se": "s",         # case / mouse / nurse：se 不能复用字母 S 的音（nose 那类 /z/ 差一点，取多数）
    "le": "əl",        # table / apple：成音节 -le
    "eo": "iː",        # people
    "th": "θ",
    "ar": "ɑːɹ",
    "sh": "ʃ",
    "or": "ɔːɹ",
    "ch": "tʃ",
    "tch": "tʃ",
    "ow": "oʊ",        # 词表里 yellow/show/window/know/throw 多，aʊ 只有 brown/now/wow
    "ou": "aʊ",        # about/house/out
    "ng": "ŋ",
    "ing": "ɪŋ",
    "ay": "eɪ",
    "ai": "eɪ",
    "ei": "iː",        # receive
    "ey": "iː",        # key/hockey
    "eigh": "eɪ",
    "ck": "k",
    "ear": "ɪɹ",       # dear/ear/near/year/hear 六个，learn/early 是 ɜːɹ
    "ie": "aɪ",        # tie/die；friend/piece 另有读法，取最长 i
    "ly": "liː",
    "au": "ɔː",        # astronaut/August/because；aunt 是 æ
    "augh": "æ",       # laugh（唯一一个）
    "aw": "ɔː",
    "al": "ɔː",        # walk/talk
    "mb": "m",
    "oa": "oʊ",        # coat/boat/koala；board 家族另算
    "oe": "uː",        # shoe
    "oi": "ɔɪ",
    "oy": "ɔɪ",
    "ful": "fəl",      # colourful/beautiful 的 -ful 在美音里弱化成 fəl
    "our": "ɔːɹ",      # four/fourth；colour 是 ɚ
    "wh": "w",
    "air": "ɛɹ",       # chair/hair/pair 全部 ɛɹ
    "ed": "d",
    "ight": "aɪt",
    "tion": "ʃən",
    "ue": "uː",        # blue/Tuesday/rescue
    "ew": "uː",        # new/newspaper
    "eau": "juː",      # beautiful
    "ui": "uː",        # juice
    "ough": "uː",      # through
    "wr": "ɹ",
    "rh": "ɹ",         # rhino
    "ce": "s",
    "de": "d",          # idea 的 de（后接弱读元音）
    "et": "ət",         # diet 的 et（弱读音节）
    "la": "lə",         # koala 的 la
    "ph": "f",
    "gh": "f",         # laugh；straight 里不发音
    "kn": "n",
    "oor": "ɔːɹ",
    "qu": "kw",
    "ure": "tʃɚ",      # picture/nature 的 -ture
    "board": "bɔːɹd",
    "ment": "mənt",
}

VOWELS = "iɪeɛæaɑɒɔoʊuʌəɜɚ"

# 单音素太短会听不出，给这些延音加长（塞音不加长，加了反而怪）
STRETCH = set("ɜːɹɑɔʃθŋɪəʊuːiːaɪeɪaʊɔɪfswmɹnljb" + "ː")


def needed():
    src = open(LIST_JS, encoding="utf-8").read()
    m = re.search(r"NEEDED:\s*\[(.*?)\]", src, re.S)
    return re.findall(r'"([^"]+)"', m.group(1))


def load_voice(model, config):
    from piper import PiperVoice

    return PiperVoice.load(model, config_path=config)


def split_phonemes(ipa, id_map):
    """按模型 phoneme_id_map 的键做最长匹配切分（'aɪ' 这类多码点音素要整块匹配）。"""
    keys = sorted(id_map.keys(), key=len, reverse=True)
    out, i = [], 0
    while i < len(ipa):
        for k in keys:
            if not k.strip() or k in "^$_-'()[]{}0123456789":
                continue
            if ipa.startswith(k, i):
                out.append(k)
                i += len(k)
                break
        else:
            raise KeyError(f"模型里没有音素 {ipa[i]!r}（{ipa}）")
    return out


def with_length(ipa):
    """纯辅音（θ / ʃ / ŋ / tʃ 这类）单发太短，补延长记号；有元音的不动。"""
    if not any(v in ipa for v in VOWELS):
        return ipa + "ː"
    return ipa


def synth_one(voice, ipa, length_scale=1.35):
    from piper.config import SynthesisConfig

    ids = voice.phonemes_to_ids(split_phonemes(with_length(ipa), voice.config.phoneme_id_map))
    cfg = SynthesisConfig(length_scale=length_scale, normalize_audio=False)
    audio = voice.phoneme_ids_to_audio(ids, syn_config=cfg)
    return np.asarray(audio, dtype=np.float32)


def trim_norm(audio, sr, thresh_ratio=0.02, pad_ms=15):
    peak = float(np.max(np.abs(audio))) or 1.0
    idx = np.where(np.abs(audio) > peak * thresh_ratio)[0]
    if len(idx) == 0:
        return audio
    pad = int(sr * pad_ms / 1000)
    a, b = max(0, idx[0] - pad), min(len(audio), idx[-1] + pad)
    audio = audio[a:b].copy()
    # 首尾各做 5ms 淡入淡出，避免爆音
    f = max(1, int(sr * 0.005))
    if len(audio) > 2 * f:
        audio[:f] *= np.linspace(0, 1, f)
        audio[-f:] *= np.linspace(1, 0, f)
    peak = float(np.max(np.abs(audio))) or 1.0
    return audio * (10 ** (-1.5 / 20) / peak)


def resample(audio, sr_in, sr_out=44100):
    if sr_in == sr_out:
        return audio
    from math import gcd

    from scipy.signal import resample_poly

    g = gcd(sr_in, sr_out)
    return resample_poly(audio, sr_out // g, sr_in // g).astype(np.float32)


def write_mp3(path, audio, sr=44100):
    import lameenc

    pcm = np.clip(audio, -1.0, 1.0)
    pcm16 = (pcm * 32767).astype("<i2").tobytes()
    enc = lameenc.Encoder()
    enc.set_bit_rate(64)
    enc.set_in_sample_rate(sr)
    enc.set_channels(1)
    enc.set_quality(5)
    data = enc.encode(pcm16) + enc.flush()
    with open(path, "wb") as f:
        f.write(data)
    return len(data)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=r"D:\his\tts\amy.onnx")
    ap.add_argument("--config", default=r"D:\his\tts\amy.onnx.json")
    ap.add_argument("--out", default=OUT_DIR)
    ap.add_argument("--only", default="")
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--stretch", type=float, default=1.35)
    args = ap.parse_args()

    words = needed()
    want = [w for w in (args.only.split(",") if args.only else words) if w]

    missing_ipa = [w for w in want if w not in IPA]
    if missing_ipa:
        print("缺少 IPA 定义:", " ".join(missing_ipa))
        return 2

    voice = load_voice(args.model, args.config)
    sr_in = voice.config.sample_rate

    if args.dry:
        bad = []
        for w in want:
            try:
                split_phonemes(IPA[w], voice.config.phoneme_id_map)
            except KeyError as e:
                bad.append(f"{w}({e})")
        print(f"IPA 符号检查：{len(want) - len(bad)}/{len(want)} 可用")
        if bad:
            print("不支持:", " ".join(bad))
        return 1 if bad else 0

    os.makedirs(args.out, exist_ok=True)
    rows, fail = [], []
    for w in want:
        try:
            ls = args.stretch
            for _try in range(3):
                raw = synth_one(voice, IPA[w], ls)
                a = trim_norm(resample(raw, sr_in), 44100)
                dur = len(a) / 44100
                if 0.26 <= dur <= 0.48:
                    break
                ls *= 0.85 if dur > 0.48 else 1.15
                ls = min(2.2, max(0.7, ls))
            dur = len(a) / 44100
            path = os.path.join(args.out, f"{w}.mp3")
            size = write_mp3(path, a)
            rows.append((w, IPA[w], dur, size))
            print(f"  {w:6s} {IPA[w]:8s} {dur*1000:5.0f}ms {size/1024:5.1f}KB")
        except Exception as e:  # noqa: BLE001
            fail.append((w, str(e)))
            print(f"  {w:6s} 失败：{e}")

    print(f"\n合成完成 {len(rows)}/{len(want)} 条，输出 {args.out}")
    if rows:
        ds = [r[2] for r in rows]
        print(f"时长 {min(ds)*1000:.0f}–{max(ds)*1000:.0f}ms，平均 {sum(ds)/len(ds)*1000:.0f}ms")
        short = [r[0] for r in rows if r[2] < 0.09]
        if short:
            print("偏短（<90ms，可能需要 --stretch 调大后重跑）:", " ".join(short))
    if fail:
        print("失败:", fail)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
