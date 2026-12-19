import { ShapeNode } from './ShapeNode.js';
export class Rect extends ShapeNode {
    radius = 0;
    constructor(options = {}) {
        super(options);
        this.assignOptions(options);
    }
    // 静态路径构建：给定几何参数直接画圆角矩形，供外部复用同一套绘制（实例 render 也走这里）
    static buildPath(ctx, width, height, radius) {
        ctx.roundRect(0, 0, width, height, radius);
    }
    buildPath(ctx) {
        Rect.buildPath(ctx, this.width, this.height, this.radius);
    }
}
