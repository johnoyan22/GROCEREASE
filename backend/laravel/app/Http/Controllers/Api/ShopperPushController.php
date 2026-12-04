<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ShopperPush;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

class ShopperPushController extends Controller
{
    public function show(Request $request, ShopperPush $push)
    {
        $input = $request->validate(['device' => 'required|uuid']);
        $available = $push->available();
        return response()->json([
            'public_key' => $available ? config('webpush.publicKey') : null,
            'enabled' => $available && DB::table('shopper_push_subscriptions')->where('user_id', $request->user()->id)
                ->where('device_hash', hash('sha256', $input['device']))->exists(),
        ])->header('Cache-Control', 'no-store, private');
    }

    public function store(Request $request, ShopperPush $push)
    {
        abort_unless($push->available(), 503, 'Order notifications are unavailable on this server.');
        $input = $request->validate([
            'device' => 'required|uuid',
            'subscription' => 'required|array:endpoint,keys',
            'subscription.endpoint' => 'required|string|url:https|max:2048',
            'subscription.keys' => 'required|array:p256dh,auth',
            'subscription.keys.p256dh' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]{87}$/D'],
            'subscription.keys.auth' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]{22}$/D'],
        ]);
        $data = $input['subscription'];
        abort_unless($push->validEndpoint($data['endpoint']), 422, 'This browser’s push service is unsupported.');
        DB::transaction(function () use ($request, $input, $data, $push) {
            $user = $request->user()->id;
            $push->revoke($user, $input['device']);
            DB::table('shopper_push_subscriptions')->upsert([[
                'user_id' => $user, 'device_hash' => hash('sha256', $input['device']), 'endpoint_hash' => hash('sha256', $data['endpoint']),
                'subscription' => Crypt::encryptString(json_encode($data, JSON_THROW_ON_ERROR)), 'created_at' => now(), 'updated_at' => now(),
            ]], ['endpoint_hash'], ['user_id', 'device_hash', 'subscription', 'updated_at']);
        }, 3);
        return response()->json(['enabled' => true]);
    }

    public function destroy(Request $request, ShopperPush $push)
    {
        $input = $request->validate(['device' => 'required|uuid']);
        $push->revoke($request->user()->id, $input['device']);
        return response()->json(['enabled' => false]);
    }
}
