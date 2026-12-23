export * from "./validation";
export { readDataModel, updateDataModel, type DataModel, type DataModelLimits } from "./data-model/pointer";
export { SurfaceDataModel, type SurfaceSnapshot } from "./data-model/surface";

/** @internal Entry identifier used by import smoke tests. */
export const __entry = "omnichatkit/a2ui";
