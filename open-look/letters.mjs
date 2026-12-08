// The letters on signs, in capitals large and small as if carved: a sheet of 16 x 16 characters, 8 pixels each.
import { Tile } from './paint.mjs';

/** Each character's rows from the top, one base 32 digit a row: its five bits are pixels, the first leftmost. */
const LETTERS = `
  ! ggggg0g " kk # aavavaa $ 4fke5u4 % op248j3 & cicdiid ' gg ( 48ggg84 ) g84448g * 0level + 044v44 , 000000gg - 000u . 000000g / 122488g
  0 ciiiiic 1 4c4444e 2 eh168gv 3 eh161he 4 26aiv22 5 vgu11he 6 78guhhe 7 v122444 8 ehhehhe 9 ehhf12s
  : 00g000g ; 00g000gg < 048g84 = 00v0v > 0g848g ? eh12404 @ ehnlnge
  A 4ahhvhh B uhhuhhu C fgggggf D sihhhis E vgguggv F vgguggg G fggjhhf H hhhvhhh I s88888s J 72222ic K hikokih L ggggggv M hrllhhh
  N hppljjh O ehhhhhe P uhhuggg Q ehhhlid R uhhukih S fgge11u T v444444 U hhhhhhe V hhhhha4 W hhhllla X hha4ahh Y hha4444 Z v1248gv
  [ sgggggs \\ g884221 ] s44444s ^ 4ah _ 0000000v \` g8
  a 00ciuii b 00sisis c 00eggge d 00siiis e 00ugsgu f 00ugsgg g 00egmie h 00iiuii i 00s888s j 00222ic k 00ikoki l 00ggggu m 00hrlhh
  n 00iqmii o 00ciiic p 00sisgg q 00ciime r 00siski s 00egc2s t 00v4444 u 00iiiic v 00hhaa4 w 00hhlrh x 00iccci y 00ha444 z 00u2cgu
  { 488g884 | ggggggg } g88488g ~ 009m`
  .trim()
  .split(/\s+/);

export default function letters(add) {
  add('font/ascii', () => {
    const t = new Tile(128);
    for (let k = 0; k < LETTERS.length; k += 2) {
      const code = LETTERS[k].charCodeAt(0);
      [...LETTERS[k + 1]].forEach((d, y) => {
        const bits = Number.parseInt(d, 32);
        for (let x = 0; x < 5; x++) if (bits & (16 >> x)) t.dot((code % 16) * 8 + x, (code >> 4) * 8 + y, 'ffffff');
      });
    }
    return t;
  });
}
