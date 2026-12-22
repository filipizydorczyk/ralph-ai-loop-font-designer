declare module "clipper-lib" {
  interface IntPoint {
    X: number;
    Y: number;
  }
  type Path = IntPoint[];
  type Paths = Path[];
  const ClipperLib: {
    Clipper: new () => {
      AddPaths(paths: Paths, type: number, closed: boolean): boolean;
      Execute(op: number, solution: Paths, subjFill: number, clipFill: number): boolean;
    };
    ClipperOffset: new (miterLimit?: number, arcTolerance?: number) => {
      AddPaths(paths: Paths, join: number, end: number): void;
      Execute(solution: Paths, delta: number): void;
    };
    ClipType: { ctUnion: number };
    PolyType: { ptSubject: number };
    PolyFillType: { pftNonZero: number };
    JoinType: { jtRound: number; jtMiter: number };
    EndType: { etClosedPolygon: number };
  };
  export default ClipperLib;
}
