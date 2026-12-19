export interface SerializedCommand {
    readonly kind: string;
    readonly payload: unknown;
}
export interface HistoryCommand {
    readonly type?: string;
    redo(): void;
    undo(): void;
    toJSON?(): SerializedCommand | null;
}
export interface HistoryCapability {
    exec(cmd: HistoryCommand): void;
    record(cmd: HistoryCommand): void;
    undo(): HistoryCommand | undefined;
    redo(): HistoryCommand | undefined;
    clear?(): void;
    readonly canUndo: boolean;
    readonly canRedo: boolean;
    readonly undoCount?: number;
    readonly redoCount?: number;
    exportJSON?(): HistorySnapshot | null;
    importJSON?(data: HistorySnapshot, revive: (s: SerializedCommand) => HistoryCommand | null): boolean;
    takeStacks?(): {
        undo: HistoryCommand[];
        redo: HistoryCommand[];
    };
    restoreStacks?(undo: readonly HistoryCommand[], redo: readonly HistoryCommand[]): void;
}
export interface HistorySnapshot {
    readonly version: number;
    readonly undo: readonly SerializedCommand[];
    readonly redo: readonly SerializedCommand[];
}
export declare const HISTORY_CAPABILITY: import("../Capability.js").CapabilityKey<HistoryCapability>;
export declare class CompositeCommand implements HistoryCommand {
    private readonly commands;
    readonly type?: string;
    constructor(type: string | undefined, commands: HistoryCommand[]);
    redo(): void;
    undo(): void;
    toJSON(): SerializedCommand | null;
}
export declare function compose(type?: string, ...commands: HistoryCommand[]): HistoryCommand;
