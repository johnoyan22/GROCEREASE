<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class PublicCatalogController extends Controller
{
    public function categories(): JsonResponse
    {
        // One real catalog photo per category, shared names across stores shown once.
        // No inventory quantities, supplier costs, staff or shopper data are public here.
        $representatives = DB::table('products as p')
            ->join('categories as c', fn ($join) => $join->on('c.id', '=', 'p.category_id')->on('c.store_id', '=', 'p.store_id'))
            ->join('stores as s', 's.store_id', '=', 'p.store_id')
            ->where('s.status', 'active')->where('c.status', 'active')
            ->whereNotNull('p.image_path')
            ->whereExists(fn ($q) => $q->selectRaw('1')->from('store_inventory as i')
                ->whereColumn('i.product_id', 'p.product_id')->whereColumn('i.store_id', 'p.store_id')->where('i.status', 'active'))
            ->groupBy('c.name_key')->selectRaw('MIN(p.product_id) as product_id');
        $categories = DB::query()->fromSub($representatives, 'r')
            ->join('products as p', 'p.product_id', '=', 'r.product_id')
            ->join('categories as c', 'c.id', '=', 'p.category_id')
            ->orderBy('c.name_key')->limit(24)
            ->get(['c.name', 'p.product_name', 'p.size', 'p.image_path'])
            ->filter(fn ($row) => preg_match('~\Aproducts/[a-zA-Z0-9/_-]+\.(?:jpg|jpeg|png|webp)\z~', $row->image_path))
            ->values();

        return response()->json(['categories' => $categories])->header('Cache-Control', 'no-store, private');
    }
}
