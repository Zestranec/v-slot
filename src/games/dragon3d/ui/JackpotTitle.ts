import { t } from '@/engine/headless';
import { config } from '../config';
import { CanvasPlane } from '../gl/Label';
import { ORDER } from './order';

/** Gold leaf, a dark extrusion and a raised diamond on a pair of filigree
 * rules. Keep the centre clear below this for the live WinBox amount. */
export class JackpotTitle extends CanvasPlane {
  constructor() {
    super(ORDER.title + 1, 1.24);
    const c = this.begin(540, 212);
    const palette = (a: number, b: number, colors: string[]) => {
      const g = c.createLinearGradient(0, a, 0, b);
      colors.forEach((value, i) => g.addColorStop(i / (colors.length - 1), value));
      return g;
    };
    const gold = palette(-42, 33, ['#FFE097', '#FFFFDD', '#FFDD58', '#F6A019', '#CE5706', '#FFC430', '#FFFFA1']);
    const edge = palette(-52, 48, ['#FFF4AF', '#BD5711', '#FFF78A', '#853219', '#FFE66E']);
    const path = (points: number[][], fill: CanvasGradient | string) => {
      c.beginPath();
      for (const [x, y] of points) c.lineTo(x, y);
      c.closePath();
      c.fillStyle = fill;
      c.fill();
    };
    const halo = c.createRadialGradient(0, 0, 15, 0, 0, 262);
    halo.addColorStop(0, '#2B0D06');
    halo.addColorStop(.68, '#340B03E8');
    halo.addColorStop(1, '#1A041300');
    c.save();
    c.scale(1, .41);
    c.fillStyle = halo;
    c.fillRect(-266, -242, 532, 484);
    c.restore();
    for (const sign of [-1, 1]) {
      c.save();
      c.scale(sign, 1);
      path([[19,-61],[174,-54],[54,-55],[26,-57]], '#FFCE57');
      path([[4,60],[191,55],[64,61],[13,63]], '#FFBD43');
      path([[24,-62],[8,-67],[0,-85],[0,-47]], '#FFCF44');
      path([[17,-62],[0,-79],[0,-49]], '#FFF4A2');
      path([[10,-62],[0,-74],[0,-52]], sign > 0 ? '#FF7D0F' : '#FFCF36');
      path([[0,-62],[10,-62],[0,-52]], '#BC370C');
      path([[44,-64],[90,-84],[62,-66]], '#FFD563');
      path([[18,-69],[57,-89],[37,-67]], '#FFE788');
      c.restore();
    }
    const label = t('celebration.jackpot');
    c.font = '1000 90px "Arial Black", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.scale(Math.min(1.08, 462 / c.measureText(label).width), 1.08);
    for (const [dy, sw, color] of [[5, 15, '#311000'], [4, 10, edge], [1, 7, '#581A08'], [-1, 3, '#FFF5A6']] as const) {
      c.strokeStyle = color;
      c.lineWidth = sw;
      c.strokeText(label, 0, dy);
    }
    c.fillStyle = gold;
    c.fillText(label, 0, -1);
    this.end();
    this.position.set(config.canvas.width / 2, -config.canvas.height * .432, 0);
    this.visible = false;
  }
}
