<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Store extends Model
{
    public const STATUS_ACTIVE = 'active';

    public const STATUS_INACTIVE = 'inactive';

    protected $primaryKey = 'store_id';
    protected $appends = ['logo_url'];

    public function getLogoUrlAttribute(): ?string
    {
        $path = $this->attributes['logo_path'] ?? null;
        return is_string($path) && preg_match('~\Astores/logos/[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)\z~D', $path)
            ? '/api/public/stores/'.$this->store_id.'/logo?v='.substr(hash('sha256', $path), 0, 16) : null;
    }

    protected $fillable = [
        'store_name',
        'address',
        'status',
        'latitude', 'longitude', 'is_demo',
    ];

    protected $attributes = [
        'status' => self::STATUS_ACTIVE,
    ];

    protected function casts(): array
    {
        return ['latitude' => 'decimal:7', 'longitude' => 'decimal:7', 'location_confirmed_at' => 'datetime', 'is_demo' => 'boolean', 'operating_hours' => 'array', 'pickup_service_hours' => 'array', 'paid_order_holding_hours' => 'integer', 'pickup_preparation_minutes' => 'integer', 'pickup_window_minutes' => 'integer'];
    }

    public function scopeActive(Builder $query): Builder
    {
        return $query->where('status', self::STATUS_ACTIVE);
    }

    public function storeInventories(): HasMany
    {
        return $this->hasMany(StoreInventory::class, 'store_id', 'store_id');
    }

    public function products(): HasMany
    {
        return $this->hasMany(Product::class, 'store_id', 'store_id');
    }

    public function staffStoreAssignments(): HasMany
    {
        return $this->hasMany(StaffStoreAssignment::class, 'store_id', 'store_id');
    }
}
