<?php

return [
    // Supported demonstration radii. Invalid configuration fails closed, never expands the radius.
    'radius_m' => env('GROCEREASE_NEARBY_RADIUS_METERS', 100),
    'max_results' => 20,
];
