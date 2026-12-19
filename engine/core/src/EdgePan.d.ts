import type { App } from "./App.js";
export declare class EdgePan {
    private app;
    private onPan;
    zone: number;
    private raf;
    private last;
    constructor(app: App, onPan: (clientX: number, clientY: number) => void);
    start(clientX: number, clientY: number): void;
    update(clientX: number, clientY: number): void;
    stop(): void;
    private tick;
}
