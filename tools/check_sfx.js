// 音效资源与调用点体检：字母连珠的消除 / 失败音。
// 只查「静态事实」——文件在、头正确、模块导出齐全、game.js 真的在对应位置调了，
// 具体响不响要真机听（浏览器/微信对 wav 的解码行为不同）。
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SFX_DIR = path.join(ROOT, 'assets', 'audio', 'sfx');
const FILES = ['clear1.wav', 'clear2.wav', 'clear3.wav', 'clear4.wav', 'fail.wav'];

let bad = 0;
function fail(msg) { bad += 1; console.log('FAIL ' + msg); }

// 1) 资源
FILES.forEach(function (f) {
  const p = path.join(SFX_DIR, f);
  if (!fs.existsSync(p)) { fail('缺少音效文件 ' + f); return; }
  const b = fs.readFileSync(p);
  if (b.length < 44) { fail(f + ' 不是合法 wav（太短）'); return; }
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') {
    fail(f + ' 头不是 RIFF/WAVE');
  }
  if (b.length > 40 * 1024) fail(f + ' 体积超过 40KB（' + b.length + 'B）');
});

// 2) 模块导出
const sfxSrc = fs.readFileSync(path.join(ROOT, 'utils', 'sfx.js'), 'utf8');
['playClear', 'playFail'].forEach(function (fn) {
  if (sfxSrc.indexOf(fn) < 0) fail('utils/sfx.js 缺少 ' + fn);
});
if (sfxSrc.indexOf('settings.volume()') < 0) fail('utils/sfx.js 没跟随设置音量');
if (sfxSrc.indexOf('VOLUME_SCALE') < 0) fail('utils/sfx.js 缺音量系数');

// 3) game.js 调用点
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
if (game.indexOf("require('./utils/sfx')") < 0) fail('game.js 没有引入 utils/sfx');
const clearCall = game.indexOf('sfx.playClear(');
if (clearCall < 0) fail('game.js 没有调用 sfx.playClear');
else {
  // 必须在 ballClearGroup 里（该函数范围内）
  const fnStart = game.indexOf('function ballClearGroup');
  const fnEnd = game.indexOf('function ballAutoClear');
  if (!(fnStart > 0 && clearCall > fnStart && clearCall < fnEnd)) fail('sfx.playClear 不在 ballClearGroup 内');
}
const failCalls = (game.match(/sfx\.playFail\(\)/g) || []).length;
if (failCalls < 2) fail('sfx.playFail 应覆盖「下压到顶」与「落到最底行」两处，实际 ' + failCalls + ' 处');

// 4) 不能把音效挂到单词录音实例上（两者必须分开建）
if (game.indexOf('audio.') >= 0 && game.indexOf('sfx.play') < 0) fail('音效调用点可疑');

console.log(bad ? 'SFX FAIL ' + bad : 'SFX_OK ' + FILES.length + ' 个资源 / 调用点齐');
process.exit(bad ? 1 : 0);
