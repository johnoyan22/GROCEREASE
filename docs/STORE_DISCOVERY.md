# Store discovery and location behavior

Store discovery helps a Shopper choose a pickup store. It is not proof of
physical presence and is not a shopping geofence. Checkout independently
checks the selected store's pickup windows, availability, and prices.

## Store locations

In **Admin → Store Management → Edit details**, enter both coordinates or
choose and confirm a map pin. Zero coordinates are valid. Leaving both
coordinates blank keeps the store available for manual selection but excludes
it from nearby results. Existing stores are not assigned invented locations.
The demonstration flag defaults to true for this capstone; a demo store is not
an endorsement by a retailer.

Nearby discovery is configured in `backend\laravel\.env`:

```dotenv
GROCEREASE_NEARBY_RADIUS_METERS=100
```

Only 50 and 100 metres are supported. Invalid values disable nearby discovery
rather than expanding the search area. Clear Laravel's cached configuration
after changing the setting:

```powershell
php artisan config:clear
```

The backend computes Haversine straight-line distance using a 6,371,008.8 m
Earth radius, returns at most 20 stores, and breaks effectively equal-distance
ties by store ID. Distances are estimates, not walking routes. The public
store endpoint returns the basic list; nearby coordinates are submitted in an
uncached POST body rather than in a URL. This feature does not persist the
Shopper's discovery coordinates or pass them to AI. A guest's selected store
ID may be held in session storage and is revalidated after sign-in; an
account's saved store and cart take priority.

Automatic GPS selection is deliberately conservative. It runs only when the
Shopper has no existing selection or cart. GPS accuracy must be finite,
nonnegative, and no greater than the smaller of 30 metres or one-third of the
configured radius. The nearest candidate must still fit within the radius
after adding twice the reported accuracy, and must be clearly separated from
the next candidate. These checks reduce ambiguous automatic choices; they do
not make GPS a guarantee. A manually confirmed point may choose a unique
nearest store, while ties within one metre are left for the Shopper to decide.
Movement or a delayed GPS result does not replace an existing account choice.
Switching stores with a nonempty cart requires explicit confirmation.

## Map rendering

The frontend uses MapLibre GL JS with the public OpenFreeMap style configured
by `VITE_MAP_STYLE_URL`. The default setup needs no API key or billing account,
but map rendering requires internet access and WebGL. Keep the map's
OpenFreeMap/OpenMapTiles/OpenStreetMap attribution visible. GrocerEase performs
its own nearby-store lookup; it does not call an external place-search or
geocoding service. If map rendering is unavailable, coordinate entry and
registered-store search remain available.

The default radius is a close-range capstone demonstration setting, not a
universal recommendation for a grocery service. Manual store selection is
available regardless of the nearby radius.

## Optional location fixtures

From `backend\laravel`, a disposable `APP_ENV=local` or `testing` database can
be seeded with the nearby-store fixture:

```powershell
php artisan db:seed --class=NearbyStoreDemoSeeder
```

The fixture uses the Cebu map starting area (`10.3157000, 123.8854000`) and
places stores approximately 30, 32, 80, and 120 metres north. At a 100 m
radius the first three are within range; at 50 m the first two are. The close
pair demonstrates why uncertain GPS should not automatically choose a store.
These fixtures contain no inventory, staff assignments, or payment setup.

Use the first-time setup procedure in the root README for schema migrations.
Do not run fixture seeders against production or shared data. Automated
browser tests use controlled GPS, HTTP, and map-style fixtures; they do not
establish that a physical device's GPS or the public map service has been
tested.
