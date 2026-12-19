import type { Node } from '../Node.js';
export interface EditableText {
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
    textHidden: boolean;
}
export interface TextEditorCapability {
    start(text: EditableText): void;
    show(options?: {
        fill?: boolean;
        point?: {
            x: number;
            y: number;
        };
    }): void;
    hide(): void;
    stop(): void;
    reposition(): void;
    bind(node: Node): void;
    hasFocus(): boolean;
    onInput?: (text: EditableText) => void;
    onEditStart?: (el: HTMLDivElement, text: EditableText) => void;
    onEditEnd?: () => void;
    onActivate?: (text: EditableText) => void;
}
export declare const TEXT_EDITOR_CAPABILITY: import("../Capability.js").CapabilityKey<TextEditorCapability>;
