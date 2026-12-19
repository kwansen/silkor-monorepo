import type { CapabilityKey, CapabilityMeta } from "./Capability.js";
import type { Plugin } from "./Plugin.js";
export interface Registration {
    impl: unknown;
    meta: CapabilityMeta;
    provider: Plugin | null;
    previous: Registration | null;
}
export declare class CapabilityRegistry {
    private isProviderInstalled;
    private entries;
    constructor(isProviderInstalled: (provider: Plugin | null) => boolean);
    provide<T>(key: CapabilityKey<T>, impl: T, meta?: Partial<CapabilityMeta>, provider?: Plugin | null): void;
    capability<T>(key: CapabilityKey<T>): T | undefined;
    require<T>(key: CapabilityKey<T>): T;
    listCapabilities(): (CapabilityMeta & {
        name: string;
    })[];
    revoke(plugin: Plugin): void;
    private findRestorable;
}
