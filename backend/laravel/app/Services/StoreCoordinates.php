<?php

namespace App\Services;

use Closure;

class StoreCoordinates
{
    public static function valid(mixed $latitude, mixed $longitude): bool
    {
        return is_numeric($latitude) && is_numeric($longitude)
            && is_finite((float) $latitude) && is_finite((float) $longitude)
            && (float) $latitude >= -90 && (float) $latitude <= 90
            && (float) $longitude >= -180 && (float) $longitude <= 180;
    }

    public static function rules(bool $required = false): array
    {
        $finite = function (string $attribute, mixed $value, Closure $fail): void {
            if (! is_numeric($value) || ! is_finite((float) $value)) {
                $fail('Enter a finite coordinate.');
            }
        };

        return [
            'latitude' => [$required ? 'required' : 'nullable', 'required_with:longitude', 'numeric', 'between:-90,90', $finite],
            'longitude' => [$required ? 'required' : 'nullable', 'required_with:latitude', 'numeric', 'between:-180,180', $finite],
        ];
    }
}
