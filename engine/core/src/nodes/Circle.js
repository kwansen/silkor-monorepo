import { Ellipse } from './Ellipse.js';
// 圆形节点：宽高恒等，radius 语义糖在构造时展开为直径
export class Circle extends Ellipse {
    constructor(options = {}) {
        if (options.radius !== undefined) {
            options.width ??= options.radius * 2;
            options.height ??= options.radius * 2;
        }
        super(options);
    }
    get radius() {
        return this.width / 2;
    }
    set radius(value) {
        this.width = this.height = value * 2;
    }
}
