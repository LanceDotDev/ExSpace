// (a) Does: Represents a 64-bit double-precision 3D vector for multi-kilometer orbital coordinates.
// (b) Reads: Double precision x, y, z components and Unity Vector3 conversion inputs.
// (c) Modifies: None (immutable-style value struct used by FloatingOrigin and HUD telemetry).

using System;
using UnityEngine;

namespace OrbitalSim.Core.FloatingOrigin
{
    /// <summary>
    /// 64-bit double-precision 3D vector for orbital coordinates beyond single-precision float limits.
    /// </summary>
    [Serializable]
    public struct DoubleVector3
    {
        public double x;
        public double y;
        public double z;

        public DoubleVector3(double x, double y, double z)
        {
            this.x = x;
            this.y = y;
            this.z = z;
        }

        public static DoubleVector3 Zero => new DoubleVector3(0d, 0d, 0d);

        public double Magnitude => Math.Sqrt(x * x + y * y + z * z);

        public Vector3 ToVector3() => new Vector3((float)x, (float)y, (float)z);

        public static DoubleVector3 FromVector3(Vector3 v) => new DoubleVector3(v.x, v.y, v.z);

        public static DoubleVector3 operator +(DoubleVector3 a, DoubleVector3 b) =>
            new DoubleVector3(a.x + b.x, a.y + b.y, a.z + b.z);

        public static DoubleVector3 operator -(DoubleVector3 a, DoubleVector3 b) =>
            new DoubleVector3(a.x - b.x, a.y - b.y, a.z - b.z);

        public static DoubleVector3 operator +(DoubleVector3 a, Vector3 b) =>
            new DoubleVector3(a.x + b.x, a.y + b.y, a.z + b.z);

        public override string ToString() => $"({x:F1}, {y:F1}, {z:F1})";
    }
}
