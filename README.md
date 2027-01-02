# Leipzig Netz 3D · V3

[Open the replay](https://leipzig-v3.pages.dev/) · [Deutsch](https://leipzig-v3.pages.dev/?lang=de) · [English](https://leipzig-v3.pages.dev/?lang=en)

Explore Leipzig from the station roofline down to the tram window. This independent project by Malla builds on [V1](https://github.com/chaitanyamalla/leipzig-network-opnv) and [V2](https://github.com/chaitanyamalla/leipzig-network-v2/tree/acbce4475b388bbd48c976a4c308acdff5018613).

- **Lines** shows service patterns, stop sequences and departures. Move the clock, follow a vehicle or ride inside.
- **Plan a trip** searches for direct connections and trips with one transfer on the loaded day. Board a leg to replay it. The search uses scheduled times, a two-minute change allowance and estimated walking time between nearby platforms under the same stop name.
- **Search** has views of Leipzig Nord, Leutzsch, MDR, Zeppelinbrücke and the City Tunnel. Walk or drive through the city and photograph landmarks to collect postcards in this browser.
- **Explore → Walk / Run / Drive** switches between speeds and vehicles. Walk at 2.8 m/s and run at 7.2 m/s. Tap **Go** to keep moving, steer with the stick or WASD, and tap **Stop** to brake. On foot, drag to change direction. **••• → Eye level** switches from behind the character to first person. Tap Drive again to open the garage.
- **Explore → Red Bull Arena → Watch match** follows the ball in a fictional 22-player match. Switch to **Wide** for both teams, or drag and tap **Follow** to resume tracking. The roof cuts away during viewing. The 96-second sequence loops with the replay clock.
- **Cab rides** offers scheduled departures from six areas. The cab display shows simulated speed, replay time, the next stop and remaining distance. Change seats to look around.
- **Layers → Street names** shows nearby named streets from OpenStreetMap at street zoom. The bottom label follows the map centre or your character. “Near” indicates a street more than 14 metres away. Rebuild the local index with `python scripts/street_names.py city.osm.pbf`.
- **Layers → Trees** lets you select Light canopy, Full canopy or Hide trees. Light canopy is the default. Branches carry separate clusters of leaves, with larger foreground trees fading as you zoom in. Walking and driving keep obstacles visible. Hiding trees removes their shadows and collisions. The browser remembers the setting.
- [City limits](https://leipzig-v3.pages.dev/?view=region) frames Leipzig. Panning, camera jumps and walking are limited to the simplified city perimeter. Neighbouring scenery remains visible across the shaded edge.
- **Explore → Landmarks & historic buildings** searches by name and filters by category. Each destination has a shareable link. Try [Gohliser Schlösschen](https://leipzig-v3.pages.dev/?sight=w36232476), [Peterskirche](https://leipzig-v3.pages.dev/?sight=w40860490) or [Wackelturm](https://leipzig-v3.pages.dev/?sight=w191703248).
- **Search** includes [Hauptbahnhof](https://leipzig-v3.pages.dev/?view=ramp), [Leutzsch](https://leipzig-v3.pages.dev/?view=lift), [Engelsdorf](https://leipzig-v3.pages.dev/?view=walkway) and [Leipzig Messe](https://leipzig-v3.pages.dev/?view=messe).

[Georgiring](https://leipzig-v3.pages.dev/?view=ring) · [Wintergartenstraße signals](https://leipzig-v3.pages.dev/?view=crossing) · [Augustusplatz](https://leipzig-v3.pages.dev/?view=augustus) · [Hauptbahnhof cycle lane](https://leipzig-v3.pages.dev/?view=cycle)

[Zeppelinbrücke](https://leipzig-v3.pages.dev/?view=zeppelin) · [Leipzig Nord](https://leipzig-v3.pages.dev/?view=nord) · [Leipzig MDR](https://leipzig-v3.pages.dev/?view=mdr) · [Leutzsch](https://leipzig-v3.pages.dev/?view=leutzsch) · [Region](https://leipzig-v3.pages.dev/?view=region)

![Leipzig Hauptbahnhof in the V3 replay](docs/hauptbahnhof.jpg)

[Cab preview](docs/cab.jpg) · [Bridge preview](docs/zeppelin.jpg) · [Tunnel entrance preview](docs/tunnel.jpg)

## Run locally

Serve the included assets from the repository root with Python 3.

```sh
python3 -m http.server 4183 --bind 127.0.0.1 --directory public
```

Open [localhost](http://127.0.0.1:4183/). Use a WebGL-capable browser with internet access for the base map and current timetable. No package build is needed. Vercel serves `public` and the optional functions in `api`. Without extra credentials feedback uses the visitor's mail app and the counter stays hidden. No external storage is needed for postcards.

## First visit and mobile display

The four-step tab tour appears on the first regular visit. Open the yellow tram logo and choose the tour to replay it. Named camera links bypass the introduction. Auto lighting tracks Leipzig local time and the date of the selected timetable, including daylight saving time. Manual light modes are available in the sky menu.

High-density phones start at up to 1.5× rendering resolution. The map adjusts its pixel ratio based on render intervals, screen area and reported device memory. Offscreen car simulation runs less often, and collision checks use a local 64 m grid. Run `node tests/mobile.cjs` for the Chrome phone layout, signal phases and lighting checks.

## Service vehicles

Open **Explore → City fleet** (German **Entdecken → Stadtflotte**) to visit an ambulance, fire engine, garbage truck, DHL van or Amazon van. Tap a visible service vehicle on the map to follow that specific vehicle until its trip ends. On a phone, tap the vehicle name to reveal the camera controls and base. Choose Orbit, Chase, Side or Above. Drag to rotate and tilt, pinch or scroll to zoom, or use the +/− controls. Stop following with the panel button or Escape. The finder chooses the closest unit of each type. **Explore → City fleet** lists all 58 simulated vehicles by stable ID, base and service area. Tap the route below a vehicle name to see its base, then the marker to return.

Each loop includes timed jobs. Ambulances collect a patient and drive to a mapped hospital for handover. Fire crews attend a simulated fire and return. The eight garbage trucks make ten stops each and parcel vans make six each. Response priority ends on return. The follow card shows the task and remaining dwell. Stops use road positions near destinations.

**Watch a crew.** Select a vehicle in the city fleet. **Replay** moves the simulation clock to a service stop at normal speed. **View crew** frames the current stop without changing time. Use **Now** to resume wall-clock playback. Pickup and hospital handover animate two medics and a folding stretcher. Fire crews operate a hose at a small simulated container fire. Collection crews tip and return a wheeled bin. Couriers set down a parcel at an estimated entrance on a surveyed wall. These temporary door models are illustrative, not verified entrance coordinates. The compiler in `scripts/service_doors.py` selects frontages from the Leipzig LoD2 files in `public/survey`.

The street layer shares five instanced batches for crew geometry and contact shadows. At street scale up to two nearby scenes are drawn on phones or five on larger screens. Distant jobs only need their timetable. Run `node tests/crews.cjs` to check crew playback in mobile emulation.

The roster contains 12 ambulances, six fire engines, eight garbage trucks and 16 vans each for DHL and Amazon. Counts, destinations and timing are illustrative. The 19 bases use OpenStreetMap facility points or way vertex means. The compiler stores OSM IDs, including [Stadtreinigung](https://www.openstreetmap.org/way/172774132), [DHL Rackwitzer Straße](https://www.openstreetmap.org/way/609164085) and [Amazon LEJ1](https://www.openstreetmap.org/way/112590309). Loops begin at connected street nodes 12–108 m from mapped facility centers. No private yard movements, live fleet sizes or actual delivery assignments are inferred.

Distant vehicles are evaluated from the replay clock, with local traffic delays carried forward through 5× replay and saved in session storage. Only nearby vehicles join the detailed road simulation. The phone limit remains 220 active traffic vehicles. After rebuilding junctions, run `python3 scripts/fleet_routes.py` with Shapely 2 to compile the route table. `node tests/dispatch.cjs` tests the roster, route continuity, off-camera movement and reacquisition.

These are stylised vehicles in the simulated traffic. They have no live tracking, dispatch or delivery data. Ambulances and fire engines run as priority responses. Other drivers yield, and simulated signals can clear a narrow approach. Where the model shows continuous pavement, responders can use parallel tram rails after checking for transit. After 1.2 seconds of near-zero movement, a responder can pass through ordinary traffic for roughly 14 metres, extending the manoeuvre until its rear bumper clears the queue. This exception excludes other responders and scheduled transit. After two seconds of continued blockage, the responder releases its signal and junction holds. Offscreen ordinary vehicles wedged inside a crossing for over eight seconds restart at their original approach. They replace a few ordinary cars within the existing traffic limits. Run `node tests/fleet.cjs` and `node tests/fleet-camera.cjs` to check picking, gestures, camera modes and tracking across street updates.

## Streets and trees

![Georgiring with direction arrows and tram tracks](docs/georgiring.jpg)

Open Search for four views along the inner ring. On selected one-way roads the renderer uses OpenStreetMap lane counts, directions and bicycle lane tags. The compiler measures the modelled asphalt across each road to place dividers, direction arrows, cycle symbols and tyre wear. The supplementary markings cover 424 street squares. Other sections retain the existing rendering. The source polygons and mapped lane attributes can have different survey dates. Turn arrows and signal pole positions are inferred.

Run `python3 scripts/junctions.py` after rebuilding the street data or road-detail.json. The script audits the 322 street files and writes public/junctions.js. It identifies 24,358 centreline splits and 537 aligned asphalt joins. The split count includes multiple approaches to the same crossing. The audit excludes raised sections from flat intersections and leaves uncertain endpoints, including driveways and cul-de-sacs, unconnected.

Moving vehicles use oriented footprints and check the turn and receiving lane before entering a junction. Vehicles check short links across tram islands together and allow opposing through movements with separate paths. A driver already in the receiving lane gets room to complete the turn. Sudden obstructions can still stop a vehicle during a turn. Run `node tests/priority.cjs` to exercise crossing conflicts, queues, yielding, tram clearance and the emergency fallback.

Cars choose between available one-way and two-way approaches, follow curves tangent to both lanes, and slow for turns and queues. Run `node tests/traffic.cjs` to check the lane handoff on the Ring.

The base plan groups 732 stop bars into 383 simulated controllers using mapped crossings and nearby OpenStreetMap signal nodes. Each controller gives one approach green at a time, followed by amber and a clearance interval. At Gerberstraße and Am Hallischen Tor, six shared paths and a single controller replace three separate controllers around the tram reservation. Cars on the same path can follow one another through a green. A red light prevents new entries while committed traffic clears. At unsignalled junctions road class approximates priority signage and drivers yield to their right on equal roads.

Nearby trams and surface trains reserve the track ahead and hold conflicting road signals red until the rear clears. Trams and buses can brake before crossing the projected route of an ambulance or fire engine on an emergency call. A vehicle already across the route clears first. S-Bahn trains retain priority. After a stop, affected trips gradually recover timetable time. Street traffic follows the replay clock through 5× speed. Faster replays cap road physics at 5× to bound phone workload, so timing can diverge. All signals, vehicle decisions and response missions are simulated. Exit checks reduce blockages, though queues and newly loaded traffic can still delay a committed car.

Run `node tests/controller.cjs` to check the base phases. With Playwright and Chrome installed, run `URL=http://127.0.0.1:4187/ node tests/ring.cjs` against a server hosting `public` to check the linked junction, a seven-car queue, and emergency holds on moving tram and bus trips.

The street-level fleet camera and rendering pass share the same position sample. Run `node tests/follow-stability.cjs` to measure alignment while moving and parked.

The tree layer combines 171,668 eligible [municipal tree records](https://opendata.leipzig.de/de/dataset/baumkataster-stadt-leipzig1) with 459,500 additional GeoSN canopy detections. The compiler excludes records marked felled, small or missing heights, and duplicate locations. Crown and stem diameters are estimated when missing or implausible. The model uses genus groups for colour and proportions. The light setting narrows crowns. Rendering can move or omit trees near roads and tracks and thin out distant groups.

## Night lighting and mobile recovery

[Open Könneritzbrücke at night](https://leipzig-v3.pages.dev/?view=elster&light=night). Streetlamps and moving headlights project light onto road and rail surfaces. Water reflections approximate nearby window groups and bridge lamps using camera position and ripple patterns. The projection can spill between overlapping road levels.

![Könneritzbrücke at night](docs/night.jpg)

Phones save the map camera, weather, lighting and replay controls in session storage. If the browser evicts the tab, returning to the same URL within 24 hours can restore the view while the scene reloads. Walk and ride sessions do not resume. Run `URL=http://127.0.0.1:4183/ node tests/night.cjs` with Playwright and Chrome to check lighting and recovery.

## Weiße Elster and Karl-Heine-Kanal

[Canal arch](https://leipzig-v3.pages.dev/?view=canal) · [Könneritzbrücke](https://leipzig-v3.pages.dev/?view=elster) · [Rail bridge](https://leipzig-v3.pages.dev/?view=viaduct) · [Karl-Heine-Bogen](https://leipzig-v3.pages.dev/?view=bogen)

![Könneritzbrücke from the river](docs/elster.jpg)

At zoom 14 and closer the 3D view uses local shoreline geometry. The compiler joins OSM polygons before slicing them into 400 m cells and marks internal cuts so they never become walls. Open surface lines fill gaps using mapped widths where available. Boat, wildlife and swimming heights follow the rendered water triangles. Steep canal sections use the lower path profiles to place a separate paved terrace.

The exported water polygons cover the mapped surface centrelines of the Weiße Elster (26.71 km), Karl-Heine-Kanal (3.11 km) and Elsterflutbett (3.70 km) inside the buffered project boundary. This continuity check does not establish bank width or historical water levels.

The build groups 545 crossing profiles into 390 records using bridge footprints where possible. One physical crossing can have several records. A total of 297 profiles across 188 groups had usable [GeoSN DOM1 and DGM1](https://www.geodaten.sachsen.de/downloadbereich-digitale-hoehenmodelle-4851.html) samples. The compiler estimates the relative water level from the deck and ground rasters, then reconciles it with existing approach heights. Other sections use modelled levels. The deck openings, stonework and [Könneritzbrücke truss](https://leipziger-industriekultur.de/ernst-mey-strase-konneritzbrucke/) are visual approximations. The model cannot provide navigation or engineering clearances.

To rebuild, run `python3 scripts/waterways.py Leipzig.osm.pbf /path/to/elevation-tiles` with NumPy, Shapely 2.1+, pyproj, Pillow and osmium installed. Use a local working directory with the original 2 km GeoSN DGM1 and DOM1 TIFF ZIPs (UTM zone 33N). The source data is modified under dl-de/by-2-0 and ODbL as credited below. The directory also holds a local extraction cache and audit report. Regenerate both JSON files after changing `bridges.json` because the patch indices refer to its original order.

## Völkerschlachtdenkmal and See der Tränen

[Monument and pool](https://leipzig-v3.pages.dev/?view=monument) · [Entrance stairs](https://leipzig-v3.pages.dev/?view=terrace)

![Entrance court, stairs and reflecting pool](docs/monument-terrace.jpg)

Walk up from the pool to the entrance and turn left or right to climb to the upper terrace. The Völkerschlachtdenkmal postcard starts on the opposite bank. The water shader approximates the silhouette of the stone tiers. The relief at the entrance, stair widths, handrails and individual paving details are artistic reconstructions.

The garden uses two [GeoSN DGM1 elevation tiles](https://www.geodaten.sachsen.de/downloadbereich-digitale-hoehenmodelle-4851.html), modified under dl-de/by-2-0, and OpenStreetMap path geometry and step counts. The renderer samples a smoothed 2 m grid with a local datum of 141 m. It fits the court and terrace to the measured levels and blends the edges into the flat city. See also the [monument association’s account of the main staircase, pool and Linden stairs](https://www.voelkerschlachtdenkmal.de/index.php/p1).

To rebuild, install Pillow in addition to the Python dependencies below and obtain the two DGM1 ZIP files from [Saxony’s download catalogue](https://www.geodaten.sachsen.de/batch-download-4719.html). The compiler writes the garden grid and path outlines.

```sh
python3 scripts/monument.py dgm1_33318_5686_2_sn_tiff.zip Leipzig.osm.pbf dgm1_33318_5688_2_sn_tiff.zip
```

## Architectural coverage and station access

![Gohliser Schlösschen in the replay](docs/gohlis.jpg)

The 3,414 directory entries include 28 individually modelled sites, 2,138 places matched to existing municipal LoD2 solids, 358 approximations of small objects and 890 locations without a dedicated model. Several places can share a building. The 5,622 matched solid records use a wall-by-wall pass for fenestration, ledges, pilasters and other relief. Ornament and materials are interpretations. The directory uses selected OpenStreetMap tags and is incomplete, especially for sites without names or heritage tags. It is independent of the postcard collection.

Design references include [TU Dresden on the Gohlis pavilion](https://tu-dresden.de/gsw/phil/ikm/kuge/ressourcen/dateien/rund/kunstgeschichte_dresden/15_leipzig_gohliser_schloesschen?lang=de), [Leipzig Tourism on Peterskirche](https://www.leipzig.travel/poi/peterskirche), [the Rosental observation tower](https://www.leipzig.travel/poi/aussichtsturm-wackelturm-im-rosental) and [Leipzig-Lexikon on the Bach monument](https://www.leipzig-lexikon.de/DENKMAL/BACH2.HTM).

![Engelsdorf pedestrian access in the replay](docs/engelsdorf.jpg)

The stop compiler identified 310 possible ramp ends on 186 stop outlines by comparing mapped foot and cycle paths with platform tips. The active timetable determines which are drawn. Ramp lengths, tactile paving, bridge trim and door alignment are estimated. The 17 modelled surface lift shafts are static. Only the stairs, ramps and platform surfaces support walking. This visualisation does not provide verified accessible routes or lift status.

## City and transport geometry

Hauptbahnhof has a replay-driven clock, modelled entrance arches and six tram canopies based on mapped roof outlines. The structural details are illustrative. Close views add raised rail profiles, sleepers and fasteners where applicable, with reduced detail on mobile and in low-power mode.

The aerial layer uses 81 [GeoSN RGB orthophoto](https://www.geodaten.sachsen.de/downloadbereich-dop-4826.html) tiles across central Leipzig. Toggle it in Layers. Run `python3 scripts/imagery.py` from the repository root to download missing tiles. Imagery, building and rail surveys have different capture dates.

The city streams 217 tiles with 172,596 building solids, including walls, ridges and sloped roofs. A building may comprise several solids. The offline roof cleanup removes open sheets only if the surviving shell has paired edges above ground. It retains wall geometry and solid order for heritage matching. Run `python3 scripts/clean_roofs.py` without flags for a dry run. The converter keeps custom landmarks and excludes potential conflicts with mapped surface rails and railway platforms. Other structures can use the existing map extrusion renderer. Use `?survey=0` for comparison. Colours, windows, interiors and many small details are illustrative.

The street mesh uses V2's survey and transport data with a new pass over the packed coordinates. It reconciles coincident ramp vertices across tile boundaries, removes collapsed rings, trims 40 of 85 railway platform outlines for clearance, and retriangulates the changed platforms. The renderer samples neighbouring deck heights under tram tracks and draws bevelled street edges. Zeppelinbrücke represents a completed two-track layout. Terrain, crossings, ramps and deck elevations are approximations.

The matcher uses OpenStreetMap track geometry, corrections and a graph search for missing sections. It checks travel direction at island platforms, looks for a connected approach and departure on the same track when a train reverses, and follows mapped curves between sparse hand-drawn anchors on the same track. Consecutive sections share one halt. Where a shape is missing, a compatible same-line approach at the same station may be used. Unresolved gaps are interpolated. The model cannot confirm a particular platform allocation or track through a complex junction.

## Rebuild V3 assets

Use Python 3.12 with numpy, pyproj, pyshp, shapely 2, osmium and mapbox-earcut. Start with an unmodified [V2 checkout](https://github.com/chaitanyamalla/leipzig-network-v2/tree/acbce4475b388bbd48c976a4c308acdff5018613) next to this directory. Download the [Leipzig OSM extract](https://download.bbbike.org/osm/bbbike/Leipzig/Leipzig.osm.pbf) and extract the [municipal LoD2 shapefiles](https://geodaten.leipzig.de/open_data/organisationseinheit/Amt_fuer_Geoinformation_und_Bodenordnung/3d/LoD2/GEB3D_Leipzig_LoD2_Shapefile.zip) into a directory containing the .shp files. Upstream changes can require a review of junctions.

```sh
mkdir -p build
python3 scripts/osm_from_pbf.py Leipzig.osm.pbf build/tram.json
python3 scripts/osm_from_pbf.py Leipzig.osm.pbf build/rail.json --rail
python3 scripts/build_tracks.py --tram build/tram.json --rail build/rail.json --data public/data.json --boundary scripts/leipzig_boundary.json --out build/tracks.json
PYTHONPATH=scripts python3 -c 'from finish_sites import fix_tracks; fix_tracks("build/tracks.json","public")'
python3 scripts/refine.py ../leipzig-network-v2/public
python3 scripts/survey.py /path/to/shapefiles
python3 scripts/clean_roofs.py --write
python3 scripts/heritage.py Leipzig.osm.pbf
python3 scripts/road_detail.py Leipzig.osm.pbf
python3 scripts/municipal_trees.py Baumkataster_Stadt_Leipzig.csv
```

The [daily workflow](.github/workflows/daily-data.yml) builds timetable days from DELFI and replaces the generated `daily-data` branch. Keep manual edits on main. The browser requests the Berlin date from that branch, then the original project's daily feed. If neither is available, a labelled sample day loads from the repository. Vehicle locations are simulated from the timetable. Delays, diversions and current construction can differ. Use official services for travel decisions.

To fill missing bus geometry, run `python3 scripts/bus_gaps.py Leipzig.osm.pbf public/data.json day1.json day2.json` with day files from the daily-data branch. This finds directed routes on mapped streets and favours ways assigned to the bus line. It cannot verify current diversions or every turn restriction. A straight connector can remain when the graph has no plausible path.

## Regression checks

```sh
node tests/routes.cjs
DETAIL=1 node tests/routes.cjs public /path/to/day.json
python3 tests/geometry.py
npm install --no-save --package-lock=false playwright
node tests/browser.cjs
node tests/crossings.cjs
node tests/roads.cjs
node tests/leipzig.cjs
node tests/monument.cjs
node tests/waterways.cjs
```

The route check measures joins and distance to the nearest mapped rail every four metres across distinct tram and S-Bahn sections. A nearby rail could be the wrong parallel track. The geometry test checks platform triangles and horizontal clearances, street rings and building tile indices. The browser test requires Chrome and a running server. Set URL to run against a deployment and SHOTS to an existing directory for screenshots.

## Data and credits

- [Stadt Leipzig, Baumkataster in CSV format](https://opendata.leipzig.de/dataset/baumkataster-stadt-leipzig1/resource/c52d0030-09ef-4dc6-9066-ef0680a13a44), transformed and combined with canopy detections under [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0).
- [Stadt Leipzig, 3D-Stadtmodell LoD2](https://opendata.leipzig.de/dataset/3d-stadtmodell) and GeoSN terrain, aerial and cadastral data, modified under [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0).
- © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and [Overture Maps](https://overturemaps.org/), derived street, rail and related databases under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). OSM extract via BBBike.
- DELFI e.V. via [gtfs.de](https://gtfs.de/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), filtered and transformed for replay.
- [OpenFreeMap](https://openfreemap.org/), OpenMapTiles, MapLibre GL JS and Three.js. Original inspiration from the [Sheffield network replay](https://network-replay-demo.amblo.uk/).


### Local search

Open the magnifying glass to look up a house number (for example **Augustusplatz 9a**), street, bridge, waterway or preset camera view. Search loads a name index on demand and a single address bucket for an exact street. Unmatched queries can use the existing Photon fallback. To rebuild the index, run `python3 scripts/search_index.py Leipzig.osm.pbf` with osmium and Shapely 2. OpenStreetMap contributors supply the data under ODbL. Coverage depends on mapped names and addresses. Run `node tests/jobs.cjs` to check timed stops and mobile search.

### Cloudflare Pages

Use the main branch, no framework preset, Node 22 or later, build command `node scripts/cloudflare.mjs` and output directory `build/pages`. Disable preview builds for the separate daily-data branch. Run in a clean checkout with no previous build/pages folder. Only the generated directory is public.

Pages sends feedback through a separate Cloudflare Worker at `/api/feedback`. Deploy Worker changes with `wrangler deploy --config feedback/wrangler.jsonc` from an authorized workstation. The GitHub Actions token remains Pages-only. The static build skips the visit counter. The scheduled timetable still loads from GitHub. Browser storage including postcards is specific to the hostname.

GitHub Actions deploys main to `leipzig-v3`. The separate `leipzig-v3-backup` project serves only the redirect in `scripts/pages-redirect` on the former leipzig-network-v3.pages.dev address. Keep that redirect out of the production build.
