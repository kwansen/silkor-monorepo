export interface CapabilityKey<T> {
    readonly name: string;
}
export declare function capabilityKey<T>(name: string): CapabilityKey<T>;
export interface CapabilityMeta {
    version: string;
    provider: string;
}
