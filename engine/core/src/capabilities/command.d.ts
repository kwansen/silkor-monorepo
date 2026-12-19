export interface CommandDefinition {
    readonly id: string;
    readonly title?: string;
    run(): void | Promise<void>;
    enabled?: () => boolean;
}
export interface CommandCapability {
    register(cmd: CommandDefinition): void;
    unregister(id: string): void;
    has(id: string): boolean;
    execute(id: string): boolean;
    list(): readonly CommandDefinition[];
    bind(combo: string, commandId: string): void;
    unbind(combo: string): void;
    guard: ((e: KeyboardEvent) => boolean) | null;
}
export declare const COMMAND_CAPABILITY: import("../Capability.js").CapabilityKey<CommandCapability>;
