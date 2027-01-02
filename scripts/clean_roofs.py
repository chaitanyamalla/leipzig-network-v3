"""Remove loose LoD2 roof surfaces without changing solid order or wall geometry."""
import sys
import struct
from collections import Counter, defaultdict
from pathlib import Path


def clean(points, faces, stats):
    # A thin eave in the survey can be an open sheet floating over an
    # already complete shell. Peel roof faces from their exposed edges.
    # Work in packed 5 cm coordinates so shared edges match exactly.
    owners = defaultdict(set)
    edges = []
    seen = set()
    removed = set()
    for i, (kind, indices) in enumerate(faces):
        boundary = set()
        for j in range(0, len(indices), 3):
            a, b, c = indices[j:j+3]
            for u, v in ((a,b),(b,c),(c,a)):
                if u != v:
                    boundary.symmetric_difference_update([(min(u,v), max(u,v))])
        edges.append(boundary)
        # Two coincident roof triangles can otherwise appear to close
        # each other's open edges. Keep one for the normal seam test.
        if kind != 1 and len(indices)==3:
            triangle = tuple(sorted(indices))
            if triangle in seen:
                removed.add(i)
                continue
            seen.add(triangle)
        for e in boundary:
            owners[e].add(i)
    queue = [e for e, ids in owners.items() if len(ids)==1]
    while queue:
        e = queue.pop()
        if len(owners[e])!=1:
            continue
        i = next(iter(owners[e]))
        if faces[i][0]==1:
            continue
        removed.add(i)
        for edge in edges[i]:
            owners[edge].remove(i)
            if len(owners[edge])==1:
                queue.append(edge)
    if not removed:
        return
    stats['candidates'] += 1
    # Fail closed. Every surviving edge above ground needs two owners.
    # In particular, never strip a roof that would leave exposed walls.
    if any(ids and len(ids)!=2 and (points[u][2] or points[v][2])
           for (u,v), ids in owners.items()):
        return
    kept = [face for i,face in enumerate(faces) if i not in removed]
    if not any(k!=1 for k,_ in kept):
        return
    return kept


def process(data, stats):
    out = bytearray()
    i = 0
    while i<len(data):
        start = i
        x,y,n,size = struct.unpack_from('<HHHI',data,i)
        i += 10
        points = list(struct.iter_unpack('<hhh',data[i:i+6*n]))
        i += 6*n
        end = i+size
        faces = []
        while i<end:
            kind,k = struct.unpack_from('<BH',data,i)
            assert kind in (1,2,3) and k and k%3==0
            idx = struct.unpack_from(f'<{k}H',data,i+3)
            assert max(idx)<n
            faces.append((kind,idx))
            i += 3+2*k
        assert i==end
        stats['solids'] += 1
        kept = clean(points,faces,stats)
        if not kept:
            out.extend(data[start:i])
            continue
        stats['repaired'] += 1
        stats['faces_removed'] += len(faces)-len(kept)
        stats['pitched' if any(k==3 for k,_ in kept) else 'flat'] += 1
        used = sorted({v for _,idx in kept for v in idx})
        lookup = {v:j for j,v in enumerate(used)}
        out.extend(struct.pack('<HHHI',x,y,len(used),sum(3+2*len(idx) for _,idx in kept)))
        for v in used:
            out.extend(struct.pack('<hhh',*points[v]))
        for kind,idx in kept:
            out.extend(struct.pack(f'<BH{len(idx)}H',kind,len(idx),*(lookup[v] for v in idx)))
    return out


if __name__=='__main__':
    stats = Counter()
    for file in sorted(Path('public/survey').glob('*.bin')):
        data = file.read_bytes()
        result = process(data, stats)
        if data!=result:
            stats['tiles'] += 1
            stats['bytes_saved'] += len(data)-len(result)
            if '--write' in sys.argv:
                file.write_bytes(result)
    print(stats)
