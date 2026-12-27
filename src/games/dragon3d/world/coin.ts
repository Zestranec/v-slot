import { CylinderGeometry } from 'three';

export const coinGeometry = (r: number) => new CylinderGeometry(r, r, r * 0.26, 18).rotateX(Math.PI / 2);
