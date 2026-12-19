import type { App } from './App.js';
export interface Plugin {
    install(app: App, canvas: HTMLCanvasElement): void;
    dispose?(): void;
}
