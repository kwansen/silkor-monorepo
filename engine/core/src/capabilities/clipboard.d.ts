export declare const SILKOR_CLIPBOARD_MIME = "web application/vnd.silkor+json";
export interface ClipboardEntry {
    kind: string;
    payload: unknown;
    text?: string;
    html?: string;
}
export interface ClipboardEventContext {
    target: HTMLElement | null;
}
export type CopyDecision = ClipboardEntry | "native" | null;
export type PasteTextDecision = "native" | "handled" | null;
export interface ClipboardConsumer {
    readonly kind: string;
    onCopy(ctx: ClipboardEventContext): CopyDecision;
    deserialize(entry: ClipboardEntry): void;
    onPasteText?(ctx: ClipboardEventContext & {
        text: string;
    }): PasteTextDecision;
}
export declare function hasTextSelection(target: Element | null): boolean;
export declare function hasDocumentTextSelection(): boolean;
export interface ClipboardCapability {
    register(consumer: ClipboardConsumer): () => void;
    write(entry: ClipboardEntry): Promise<void>;
    read(kind: string): Promise<ClipboardEntry | null>;
}
export declare const CLIPBOARD_CAPABILITY: import("../Capability.js").CapabilityKey<ClipboardCapability>;
