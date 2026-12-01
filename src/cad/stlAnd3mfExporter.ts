import * as THREE from 'three';
import { zipSync, strToU8 } from 'fflate';
import type { Manifold } from 'manifold-3d';

/**
 * Converts a Z-Up Manifold CAD solid (X=Right, Y=Front, Z=Up) into a Three.js BufferGeometry
 * in Studio coordinates (X=Right, Y=Up, -Z=Front) while preserving exact CAD crease normals & UVs.
 */
export function manifoldToThreeGeometry(solid: Manifold): THREE.BufferGeometry {
  const mesh = solid.getMesh(0); // normalIdx = 0 populated by calculateNormals(0, 38)
  const numVert = mesh.numVert;
  const numProp = mesh.numProp;
  const vp = mesh.vertProperties;
  const hasNorms = numProp >= 6;

  const positions = new Float32Array(numVert * 3);
  const normals = new Float32Array(numVert * 3);
  const uvs = new Float32Array(numVert * 2);

  for (let i = 0; i < numVert; i++) {
    const base = i * numProp;
    const cx = vp[base];
    const cy = vp[base + 1];
    const cz = vp[base + 2];

    // Right-handed mapping: (x_cad, y_cad, z_cad) -> (x_cad, z_cad, -y_cad)
    const tx = cx;
    const ty = cz;
    const tz = -cy;

    positions[i * 3] = tx;
    positions[i * 3 + 1] = ty;
    positions[i * 3 + 2] = tz;

    if (hasNorms) {
      normals[i * 3] = vp[base + 3];
      normals[i * 3 + 1] = vp[base + 5];
      normals[i * 3 + 2] = -vp[base + 4];
    }

    // Triplanar-friendly metric UVs so subtle 0.12mm FDM layer bump lines run horizontally along Y!
    uvs[i * 2] = (tx + tz) * 0.04;
    uvs[i * 2 + 1] = ty * 0.12;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.triVerts), 1));

  if (hasNorms) {
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  } else {
    geo.computeVertexNormals();
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Serializes a Z-Up Manifold CAD solid directly into a Binary .STL buffer (millimeters, Z=0 build plate).
 */
export function manifoldToBinarySTL(solid: Manifold, headerLabel = 'MICRO-X110 0.2mm Manifold CAD'): Uint8Array {
  const mesh = solid.getMesh();
  const numTri = mesh.numTri;
  const numProp = mesh.numProp;
  const vp = mesh.vertProperties;
  const tv = mesh.triVerts;

  const totalBytes = 84 + numTri * 50;
  const buf = new ArrayBuffer(totalBytes);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // 80-byte ASCII header
  const cleanHeader = headerLabel.slice(0, 79);
  for (let i = 0; i < cleanHeader.length; i++) {
    bytes[i] = cleanHeader.charCodeAt(i) & 0x7f;
  }

  view.setUint32(80, numTri, true);

  let offset = 84;
  for (let t = 0; t < numTri; t++) {
    const i0 = tv[t * 3] * numProp;
    const i1 = tv[t * 3 + 1] * numProp;
    const i2 = tv[t * 3 + 2] * numProp;

    const ax = vp[i0], ay = vp[i0 + 1], az = vp[i0 + 2];
    const bx = vp[i1], by = vp[i1 + 1], bz = vp[i1 + 2];
    const cx = vp[i2], cy = vp[i2 + 1], cz = vp[i2 + 2];

    // Exact outward facet normal (B - A) x (C - A)
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    view.setFloat32(offset, nx, true);
    view.setFloat32(offset + 4, ny, true);
    view.setFloat32(offset + 8, nz, true);

    view.setFloat32(offset + 12, ax, true);
    view.setFloat32(offset + 16, ay, true);
    view.setFloat32(offset + 20, az, true);

    view.setFloat32(offset + 24, bx, true);
    view.setFloat32(offset + 28, by, true);
    view.setFloat32(offset + 32, bz, true);

    view.setFloat32(offset + 36, cx, true);
    view.setFloat32(offset + 40, cy, true);
    view.setFloat32(offset + 44, cz, true);

    view.setUint16(offset + 48, 0, true);
    offset += 50;
  }

  return bytes;
}

export interface NamedManifoldObject {
  name: string;
  solid: Manifold;
}

/**
 * Serializes one or multiple Z-Up Manifold solids into a lossless, multi-object .3MF archive
 * compatible with Bambu Studio, OrcaSlicer, PrusaSlicer, and Creality Print!
 */
export function manifoldsTo3MF(objects: NamedManifoldObject[], title = 'MICRO-X110 DIY Drone 0.2mm'): Uint8Array {
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" />
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>`;

  const objXmlChunks: string[] = [];
  const buildItemsXml: string[] = [];

  objects.forEach((item, idx) => {
    const objId = idx + 1;
    // Strip extra vertex property channels by extracting pure welded geometry via a zero-prop mesh or merging
    const cleanSolid = item.solid.asOriginal();
    const mesh = cleanSolid.getMesh();
    const numProp = mesh.numProp;
    const vp = mesh.vertProperties;
    const tv = mesh.triVerts;

    // Weld shared geometric coordinates (in case normal channels split property vertices) so 3MF is 100% manifold!
    const keyToWeldIdx = new Map<string, number>();
    const weldedVerts: string[] = [];
    const remap = new Uint32Array(mesh.numVert);

    for (let v = 0; v < mesh.numVert; v++) {
      const x = vp[v * numProp];
      const y = vp[v * numProp + 1];
      const z = vp[v * numProp + 2];
      const key = `${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`;
      let wIdx = keyToWeldIdx.get(key);
      if (wIdx === undefined) {
        wIdx = weldedVerts.length;
        keyToWeldIdx.set(key, wIdx);
        weldedVerts.push(`          <vertex x="${x.toFixed(5)}" y="${y.toFixed(5)}" z="${z.toFixed(5)}" />`);
      }
      remap[v] = wIdx;
    }

    const triLines: string[] = [];
    for (let t = 0; t < mesh.numTri; t++) {
      const v1 = remap[tv[t * 3]];
      const v2 = remap[tv[t * 3 + 1]];
      const v3 = remap[tv[t * 3 + 2]];
      if (v1 !== v2 && v2 !== v3 && v3 !== v1) {
        triLines.push(`          <triangle v1="${v1}" v2="${v2}" v3="${v3}" />`);
      }
    }

    objXmlChunks.push(`    <object id="${objId}" name="${item.name}" type="model">
      <mesh>
        <vertices>
${weldedVerts.join('\n')}
        </vertices>
        <triangles>
${triLines.join('\n')}
        </triangles>
      </mesh>
    </object>`);

    buildItemsXml.push(`    <item objectid="${objId}" />`);
  });

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Title">${title}</metadata>
  <metadata name="Application">MICRO-X110 Manifold CAD Studio (0.2mm Hyper PLA)</metadata>
  <resources>
${objXmlChunks.join('\n')}
  </resources>
  <build>
${buildItemsXml.join('\n')}
  </build>
</model>`;

  return zipSync(
    {
      '[Content_Types].xml': strToU8(contentTypesXml),
      '_rels/.rels': strToU8(relsXml),
      '3D/3dmodel.model': strToU8(modelXml),
    },
    { level: 6 }
  );
}

/**
 * Triggers a browser file download from any binary buffer.
 */
export function triggerBrowserDownload(bytes: Uint8Array, filename: string, mime = 'application/octet-stream'): void {
  const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1800);
}
