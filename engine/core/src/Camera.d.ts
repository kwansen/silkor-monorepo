import type { Bounds } from './Node.js';
export interface CameraState {
    x: number;
    y: number;
    scale: number;
}
export declare class Camera {
    private canvas;
    x: number;
    y: number;
    scale: number;
    private listeners;
    constructor(canvas: HTMLCanvasElement);
    onViewportChange(listener: () => void): () => void;
    get viewport(): CameraState;
    setViewport(state: CameraState): void;
    toWorld(clientX: number, clientY: number): {
        x: number;
        y: number;
    };
    toScreen(x: number, y: number): {
        x: number;
        y: number;
    };
    centerOn(x: number, y: number): void;
    scrollIntoView(bounds: Bounds, padding?: number): boolean;
}
