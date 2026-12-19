import { Node, type NodeOptions } from '../Node.js';
type Padding = number | [number] | [number, number] | [number, number, number] | [number, number, number, number];
interface BoxStyle {
    fill?: string;
    stroke?: string;
    lineWidth?: number;
    radius?: number | [number, number, number, number];
}
interface TextOptions extends NodeOptions {
    text?: string;
    widthRange?: [number, number];
    fill?: string;
    stroke?: string;
    lineWidth?: number;
    fontSize?: number;
    fontWeight?: number;
    wrap?: boolean;
    fontFamily?: string;
    padding?: Padding;
    lineHeight?: number;
    align?: 'left' | 'center' | 'right';
    boxStyle?: BoxStyle;
}
export declare class Text extends Node {
    private _text;
    get text(): string;
    set text(value: string);
    widthRange: [number, number] | null;
    fill: string;
    stroke: string;
    lineWidth: number;
    fontSize: number;
    fontWeight: number;
    padding: Padding;
    paddingTop: number;
    paddingRight: number;
    paddingBottom: number;
    paddingLeft: number;
    lineHeight: number;
    fontFamily: string;
    align: 'left' | 'center' | 'right';
    boxStyle: BoxStyle;
    lines: string[];
    wrap: boolean;
    textHidden: boolean;
    private measureCtx;
    private boxAscent;
    private boxDescent;
    private static measurer;
    private static getMeasurer;
    constructor(options?: TextOptions);
    measure(): void;
    private wrapLines;
    render(ctx: CanvasRenderingContext2D): void;
    private domWrapLines;
    private normalizePadding;
    private drawBox;
    private drawText;
}
export {};
