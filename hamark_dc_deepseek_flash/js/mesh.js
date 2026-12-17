// Procedural geometry: surface-nets meshing of the hamster SDF, plus eyes,
// eyelids, ground plane and whiskers.
var MESH = (function () {
  'use strict';

  var CORNER = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  var CEDGE = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

  // ------------------------------------------------------------ surface nets
  function sampleGrid(fieldFn, bmin, bmax, h) {
    var nx = Math.ceil((bmax[0] - bmin[0]) / h) + 1;
    var ny = Math.ceil((bmax[1] - bmin[1]) / h) + 1;
    var nz = Math.ceil((bmax[2] - bmin[2]) / h) + 1;
    var vals = new Float32Array(nx * ny * nz);

    // coarse pre-pass to skip empty volume
    var CB = 4;
    var cnx = Math.floor((nx - 1) / CB) + 2, cny = Math.floor((ny - 1) / CB) + 2, cnz = Math.floor((nz - 1) / CB) + 2;
    var coarse = new Float32Array(cnx * cny * cnz);
    var ci, cj, ck;
    for (ck = 0; ck < cnz; ck++) {
      var zc = bmin[2] + ck * CB * h;
      for (cj = 0; cj < cny; cj++) {
        var yc = bmin[1] + cj * CB * h;
        for (ci = 0; ci < cnx; ci++) {
          coarse[(ck * cny + cj) * cnx + ci] = fieldFn(bmin[0] + ci * CB * h, yc, zc);
        }
      }
    }
    var T = CB * h * 1.7320508 + 2.5 * h;
    var i, j, k, idx = 0;
    for (k = 0; k < nz; k++) {
      var z = bmin[2] + k * h;
      ck = Math.min(cnz - 1, Math.floor(k / CB));
      for (j = 0; j < ny; j++) {
        var y = bmin[1] + j * h;
        cj = Math.min(cny - 1, Math.floor(j / CB));
        for (i = 0; i < nx; i++) {
          ci = Math.min(cnx - 1, Math.floor(i / CB));
          var dc = coarse[(ck * cny + cj) * cnx + ci];
          if (Math.abs(dc) > T) vals[idx++] = dc;
          else vals[idx++] = fieldFn(bmin[0] + i * h, y, z);
        }
      }
    }
    return { nx: nx, ny: ny, nz: nz, vals: vals };
  }

  function surfaceNets(grid, bmin, h, fieldFn) {
    var nx = grid.nx, ny = grid.ny, nz = grid.nz, v = grid.vals;
    var sx = 1, sy = nx, sz = nx * ny;
    var cx = nx - 1, cy = ny - 1, cz = nz - 1;
    var cellVert = new Int32Array(cx * cy * cz).fill(-1);
    var verts = [];
    var vs = new Float64Array(8);
    var i, j, k, c;

    for (k = 0; k < cz; k++) {
      for (j = 0; j < cy; j++) {
        for (i = 0; i < cx; i++) {
          var base = i + j * sy + k * sz;
          vs[0] = v[base]; vs[1] = v[base + sx]; vs[2] = v[base + sy]; vs[3] = v[base + sx + sy];
          vs[4] = v[base + sz]; vs[5] = v[base + sx + sz]; vs[6] = v[base + sy + sz]; vs[7] = v[base + sx + sy + sz];
          var mask = 0;
          for (c = 0; c < 8; c++) if (vs[c] < 0) mask |= (1 << c);
          if (mask === 0 || mask === 255) continue;
          var px = 0, py = 0, pz = 0, cnt = 0;
          for (var e = 0; e < 12; e++) {
            var a = CEDGE[e][0], b = CEDGE[e][1];
            var va = vs[a], vb = vs[b];
            if ((va < 0) === (vb < 0)) continue;
            var t = va / (va - vb);
            var ca = CORNER[a], cb = CORNER[b];
            px += ca[0] + (cb[0] - ca[0]) * t;
            py += ca[1] + (cb[1] - ca[1]) * t;
            pz += ca[2] + (cb[2] - ca[2]) * t;
            cnt++;
          }
          px /= cnt; py /= cnt; pz /= cnt;
          verts.push(bmin[0] + (i + px) * h, bmin[1] + (j + py) * h, bmin[2] + (k + pz) * h);
          cellVert[(k * cy + j) * cx + i] = (verts.length / 3 - 1) | 0;
        }
      }
    }

    // ---- quads ----
    var idx = [];
    function cell(ii, jj, kk) { return cellVert[(kk * cy + jj) * cx + ii]; }
    function quad(q0, q1, q2, q3, flip) {
      if (q0 < 0 || q1 < 0 || q2 < 0 || q3 < 0) return;
      if (flip) {
        idx.push(q0, q2, q1, q0, q3, q2);
      } else {
        idx.push(q0, q1, q2, q0, q2, q3);
      }
    }
    // x edges
    for (k = 1; k < nz - 1; k++) for (j = 1; j < ny - 1; j++) for (i = 0; i < nx - 1; i++) {
      var a1 = v[i + j * sy + k * sz], b1 = v[(i + 1) + j * sy + k * sz];
      if ((a1 < 0) === (b1 < 0)) continue;
      quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), !(a1 < 0));
    }
    // y edges
    for (i = 1; i < nx - 1; i++) for (k = 1; k < nz - 1; k++) for (j = 0; j < ny - 1; j++) {
      var a2 = v[i + j * sy + k * sz], b2 = v[i + (j + 1) * sy + k * sz];
      if ((a2 < 0) === (b2 < 0)) continue;
      quad(cell(i - 1, j, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i - 1, j, k), (a2 < 0));
    }
    // z edges
    for (i = 1; i < nx - 1; i++) for (j = 1; j < ny - 1; j++) for (k = 0; k < nz - 1; k++) {
      var a3 = v[i + j * sy + k * sz], b3 = v[i + j * sy + (k + 1) * sz];
      if ((a3 < 0) === (b3 < 0)) continue;
      quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), !(a3 < 0));
    }

    // ---- smooth + reproject onto the surface ----
    var nV = verts.length / 3;
    var pos = new Float32Array(verts);
    var nbrSum = new Float32Array(nV * 3), nbrCnt = new Float32Array(nV);
    var it, q;
    for (it = 0; it < 2; it++) {
      nbrSum.fill(0); nbrCnt.fill(0);
      for (q = 0; q < idx.length; q += 3) {
        var t0 = idx[q], t1 = idx[q + 1], t2 = idx[q + 2];
        for (var m = 0; m < 3; m++) {
          var u = idx[q + m], w1 = idx[q + (m + 1) % 3], w2 = idx[q + (m + 2) % 3];
          nbrSum[u * 3] += pos[w1 * 3] + pos[w2 * 3];
          nbrSum[u * 3 + 1] += pos[w1 * 3 + 1] + pos[w2 * 3 + 1];
          nbrSum[u * 3 + 2] += pos[w1 * 3 + 2] + pos[w2 * 3 + 2];
          nbrCnt[u] += 2;
        }
      }
      for (var vi = 0; vi < nV; vi++) {
        if (nbrCnt[vi] <= 0) continue;
        var ax = pos[vi * 3], ay = pos[vi * 3 + 1], az = pos[vi * 3 + 2];
        var bx = nbrSum[vi * 3] / nbrCnt[vi], by = nbrSum[vi * 3 + 1] / nbrCnt[vi], bz = nbrSum[vi * 3 + 2] / nbrCnt[vi];
        var nx2 = ax * 0.5 + bx * 0.5, ny2 = ay * 0.5 + by * 0.5, nz2 = az * 0.5 + bz * 0.5;
        // project back to the iso-surface
        for (var pi = 0; pi < 2; pi++) {
          var d = fieldFn(nx2, ny2, nz2);
          var g = HAM.grad(nx2, ny2, nz2);
          nx2 -= g[0] * d; ny2 -= g[1] * d; nz2 -= g[2] * d;
          if (Math.abs(d) < 0.0004) break;
        }
        pos[vi * 3] = nx2; pos[vi * 3 + 1] = ny2; pos[vi * 3 + 2] = nz2;
      }
    }

    return { pos: pos, idx: idx, nV: nV };
  }

  // ------------------------------------------------------------ hamster mesh
  var HAM_LAYOUT = [
    { name: 'aPos', size: 3 },
    { name: 'aNrm', size: 3 },
    { name: 'aFlow', size: 3 },
    { name: 'aW0', size: 4 },
    { name: 'aW1', size: 4 },
    { name: 'aCoat', size: 4 },
    { name: 'aSkin', size: 3 }
  ];
  var HAM_STRIDE = 24;

  function buildHamster(h) {
    h = h || 0.0145;
    var bmin = [-0.46, -0.045, -0.86], bmax = [0.46, 0.86, 0.90];
    var grid = sampleGrid(HAM.field, bmin, bmax, h);
    var m = surfaceNets(grid, bmin, h, HAM.field);

    var data = new Float32Array(m.nV * HAM_STRIDE);
    var minY = 1e9, maxY = -1e9, minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (var i = 0; i < m.nV; i++) {
      var x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2];
      var n = HAM.grad(x, y, z);
      var A = HAM.attrsAt(x, y, z, n[0], n[1], n[2]);
      var o = i * HAM_STRIDE;
      data[o] = x; data[o + 1] = y; data[o + 2] = z;
      data[o + 3] = n[0]; data[o + 4] = n[1]; data[o + 5] = n[2];
      data[o + 6] = A.flow[0]; data[o + 7] = A.flow[1]; data[o + 8] = A.flow[2];
      data[o + 9] = A.w0[0]; data[o + 10] = A.w0[1]; data[o + 11] = A.w0[2]; data[o + 12] = A.w0[3];
      data[o + 13] = A.w1[0]; data[o + 14] = A.w1[1]; data[o + 15] = A.w1[2]; data[o + 16] = A.w1[3];
      data[o + 17] = A.coat[0]; data[o + 18] = A.coat[1]; data[o + 19] = A.coat[2]; data[o + 20] = A.coat[3];
      data[o + 21] = A.skin[0]; data[o + 22] = A.skin[1]; data[o + 23] = A.skin[2];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    var index = new Uint32Array(m.idx);
    return {
      data: data, layout: HAM_LAYOUT, stride: HAM_STRIDE, index: index,
      vertexCount: m.nV, indexCount: index.length,
      minY: minY, maxY: maxY, bounds: [minX, minY, minZ, maxX, maxY, maxZ]
    };
  }

  // ------------------------------------------------------------ unit sphere
  function buildSphere(seg, rings) {
    var data = [];
    var idx = [];
    for (var r = 0; r <= rings; r++) {
      var phi = Math.PI * r / rings;
      var y = Math.cos(phi), s = Math.sin(phi);
      for (var c2 = 0; c2 <= seg; c2++) {
        var th = 2 * Math.PI * c2 / seg;
        var x = s * Math.cos(th), z = s * Math.sin(th);
        data.push(x, y, z, x, y, z);
      }
    }
    for (r = 0; r < rings; r++) {
      for (var c = 0; c < seg; c++) {
        var a = r * (seg + 1) + c, b = a + seg + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return {
      data: new Float32Array(data),
      layout: [{ name: 'aPos', size: 3 }, { name: 'aNrm', size: 3 }],
      stride: 6, index: new Uint32Array(idx), vertexCount: data.length / 6, indexCount: idx.length
    };
  }

  // spherical cap around +Y, polar angle 0..thetaMax
  function buildCap(thetaMax, rings, seg) {
    var data = [], idx = [];
    for (var r = 0; r <= rings; r++) {
      var phi = thetaMax * r / rings;
      var y = Math.cos(phi), s = Math.sin(phi);
      for (var c = 0; c <= seg; c++) {
        var th = 2 * Math.PI * c / seg;
        var x = s * Math.cos(th), z = s * Math.sin(th);
        data.push(x, y, z, x, y, z);
      }
    }
    for (r = 0; r < rings; r++) {
      for (var c = 0; c < seg; c++) {
        var a = r * (seg + 1) + c, b = a + seg + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    return {
      data: new Float32Array(data),
      layout: [{ name: 'aPos', size: 3 }, { name: 'aNrm', size: 3 }],
      stride: 6, index: new Uint32Array(idx), vertexCount: data.length / 6, indexCount: idx.length
    };
  }

  // ------------------------------------------------------------ ground plane
  function buildPlane(size, y) {
    var s = size;
    var data = new Float32Array([
      -s, y, -s,
      s, y, -s,
      s, y, s,
      -s, y, -s,
      s, y, s,
      -s, y, s
    ]);
    return {
      data: data,
      layout: [{ name: 'aPos', size: 3 }],
      stride: 3, index: null, vertexCount: 6, indexCount: 6
    };
  }

  // ------------------------------------------------------------ whiskers
  var WHISK_LAYOUT = [
    { name: 'aRoot', size: 3 },
    { name: 'aDir', size: 3 },
    { name: 'aBend', size: 3 },
    { name: 'aPar', size: 4 },   // len, width, phase, sway
    { name: 'aT', size: 1 },
    { name: 'aSide', size: 1 }
  ];
  var WHISK_STRIDE = 15;

  function buildWhiskers() {
    var seeds = [];
    var rand = (function () { var s = 12345; return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })();

    // muzzle whiskers: 5 rows per side
    var rows = [
      { el: 0.30, n: 4, len: 0.115, up: 0.34, wid: 27 },
      { el: 0.15, n: 5, len: 0.150, up: 0.12, wid: 34 },
      { el: 0.00, n: 6, len: 0.165, up: -0.06, wid: 40 },
      { el: -0.16, n: 5, len: 0.145, up: -0.28, wid: 36 },
      { el: -0.32, n: 4, len: 0.115, up: -0.50, wid: 24 }
    ];
    for (var si = 0; si < 2; si++) {
      var side = si === 0 ? -1 : 1;
      for (var r = 0; r < rows.length; r++) {
        var row = rows[r];
        for (var c = 0; c < row.n; c++) {
          var f = (c + 0.5) / row.n;
          var az = (row.wid + f * 26) * Math.PI / 180;   // azimuth from +z toward +x
          var el = row.el + (rand() - 0.5) * 0.10;
          var cx = 0.0, cy = 0.468, cz = 0.712, rx = 0.100, ry = 0.082, rz = 0.104;
          var dx = Math.cos(el) * Math.sin(az) * side, dy = Math.sin(el), dz = Math.cos(el) * Math.cos(az);
          var px = cx + rx * dx * 0.97, py = cy + ry * dy * 0.97, pz = cz + rz * dz * 0.97;
          // outward normal of the ellipsoid
          var nx = dx / rx, ny = dy / ry, nz = dz / rz;
          var nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
          nx /= nl; ny /= nl; nz /= nl;
          // whisker direction: outward, swept forward-out, with vertical bias
          var wx = nx * 0.75 + side * 0.45, wy = row.up + (rand() - 0.5) * 0.35, wz = nz * 0.55 + 0.35;
          var wl = Math.sqrt(wx * wx + wy * wy + wz * wz);
          wx /= wl; wy /= wl; wz /= wl;
          var len = row.len * (0.72 + 0.55 * rand());
          seeds.push({
            root: [px, py, pz], dir: [wx, wy, wz],
            bend: [-side * 0.15 * rand(), -0.45 - 0.35 * rand(), -0.25 * rand()],
            len: len, wid: 0.0016 * (0.8 + 0.4 * rand()), phase: rand() * 6.283, sway: 0.6 + 0.5 * rand()
          });
        }
      }
      // brow whiskers
      for (var b = 0; b < 4; b++) {
        var t = b / 3;
        seeds.push({
          root: [side * (0.115 + 0.02 * t), 0.632 + 0.006 * t, 0.640 - 0.02 * t],
          dir: [side * (0.55 + 0.2 * t), 0.55, 0.45],
          bend: [-side * 0.2, -0.2, -0.3],
          len: 0.075 + 0.05 * rand(), wid: 0.0012, phase: rand() * 6.283, sway: 0.8
        });
      }
      // cheek whiskers
      for (var ck = 0; ck < 3; ck++) {
        seeds.push({
          root: [side * 0.175, 0.470 - 0.02 * ck, 0.560 - 0.02 * ck],
          dir: [side * 0.85, 0.05 - 0.2 * ck, 0.5],
          bend: [-side * 0.1, -0.5, -0.2],
          len: 0.09 + 0.04 * rand(), wid: 0.0013, phase: rand() * 6.283, sway: 0.7
        });
      }
    }

    var STATIONS = 7;
    var perV = STATIONS * 2;
    var total = seeds.length * perV;
    var data = new Float32Array(total * WHISK_STRIDE);
    var idx = [];
    var o = 0;
    for (var s = 0; s < seeds.length; s++) {
      var sd = seeds[s];
      // normalise direction
      var dl = Math.sqrt(sd.dir[0] * sd.dir[0] + sd.dir[1] * sd.dir[1] + sd.dir[2] * sd.dir[2]);
      var dx2 = sd.dir[0] / dl, dy2 = sd.dir[1] / dl, dz2 = sd.dir[2] / dl;
      for (var st = 0; st < STATIONS; st++) {
        var tt = st / (STATIONS - 1);
        for (var sd2 = 0; sd2 < 2; sd2++) {
          var sgn = sd2 === 0 ? -1 : 1;
          data[o++] = sd.root[0]; data[o++] = sd.root[1]; data[o++] = sd.root[2];
          data[o++] = dx2; data[o++] = dy2; data[o++] = dz2;
          data[o++] = sd.bend[0]; data[o++] = sd.bend[1]; data[o++] = sd.bend[2];
          data[o++] = sd.len; data[o++] = sd.wid; data[o++] = sd.phase; data[o++] = sd.sway;
          data[o++] = tt; data[o++] = sgn;
        }
      }
      var v0 = s * perV;
      for (var seg2 = 0; seg2 < STATIONS - 1; seg2++) {
        var a = v0 + seg2 * 2, b2 = a + 1, c2 = a + 2, d2 = a + 3;
        idx.push(a, c2, b2, b2, c2, d2);
      }
    }
    return {
      data: data, layout: WHISK_LAYOUT, stride: WHISK_STRIDE,
      index: new Uint32Array(idx), vertexCount: total, indexCount: idx.length
    };
  }

  return {
    buildHamster: buildHamster,
    buildSphere: buildSphere,
    buildCap: buildCap,
    buildPlane: buildPlane,
    buildWhiskers: buildWhiskers
  };
})();
