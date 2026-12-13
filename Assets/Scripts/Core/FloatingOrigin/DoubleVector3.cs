// (a) Does: Represents a 64-bit double-precision 3D vector for multi-kilometer orbital coordinates.
// (b) Reads: Double-precision x, y, z components and Unity Vector3 conversion inputs.
// (c) Modifies: None directly (immutable-style value struct used by FloatingOrigin and HUD telemetry).

using System;
using UnityEngine;

namespace OrbitalSim.Core.FloatingOrigin
{
    /// <summary>
    /// 64-bit double-precision 3D vector for orbital coordinates beyond single-precision float limits.
    /// Prevents distant floating-point vertex and physics jitter across multi-kilometer arenas.
    /// </summary>
    [Serializable]
    public struct DoubleVector3
    {
        public double x;
        public double y;
        public double z;

        /// <summary>Creates a 64-bit double-precision coordinate vector.</summary>
        public DoubleVector3(double x, double y, double z)
        {
            this.x = x;
            this.y = y;
            this.z = z;
        }

        /// <summary>Returns the orbital origin (0, 0, 0).</summary>
        public static DoubleVector3 Zero => new DoubleVector3(0d, 0d, 0d);

        /// <summary>Squared Euclidean length in meters squared (avoids square root).</summary>
        public double SqrMagnitude => x * x + y * y + z * z;

        /// <summary>Euclidean length in meters.</summary>
        public double Magnitude => Math.Sqrt(SqrMagnitude);

        /// <summary>Converts this 64-bit position to a single-precision Unity Vector3.</summary>
        public Vector3 ToVector3() => new Vector3((float)x, (float)y, (float)z);

        /// <summary>Converts a single-precision Unity Vector3 into a 64-bit DoubleVector3.</summary>
        public static DoubleVector3 FromVector3(Vector3 v) => new DoubleVector3(v.x, v.y, v.z);

        /// <summary>Computes the 64-bit distance in meters between two orbital coordinates.</summary>
        public static double Distance(DoubleVector3 a, DoubleVector3 b)
        {
            double dx = a.x - b.x;
            double dy = a.y - b.y;
            double dz = a.z - b.z;
            return Math.Sqrt(dx * dx + dy * dy + dz * dz);
        }

        public static DoubleVector3 operator +(DoubleVector3 a, DoubleVector3 b) =>
            new DoubleVector3(a.x + b.x, a.y + b.y, a.z + b.z);

        public static DoubleVector3 operator -(DoubleVector3 a, DoubleVector3 b) =>
            new DoubleVector3(a.x - b.x, a.y - b.y, a.z - b.z);

        public static DoubleVector3 operator +(DoubleVector3 a, Vector3 b) =>
            new DoubleVector3(a.x + b.x, a.y + b.y, a.z + b.z);

        public static DoubleVector3 operator -(DoubleVector3 a, Vector3 b) =>
            new DoubleVector3(a.x - b.x, a.y - b.y, a.z - b.z);

        /// <summary>Formats the coordinate with 0.1m precision for telemetry displays.</summary>
        public override string ToString() => $"({x:F1}, {y:F1}, {z:F1})";
    }
}
