<?php

namespace App\Services;

use App\Models\Product;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ProductPhoto
{
    private const TYPES = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'];

    public function save(UploadedFile $file): string
    {
        $extension = array_search($file->getMimeType(), self::TYPES, true);
        abort_unless($extension, 422, 'Choose a JPEG, PNG, or WebP photo.');
        $path = $file->storeAs('product-uploads', bin2hex(random_bytes(16)).'.'.$extension, 'local');
        abort_unless($path, 503, 'The product photo could not be saved.');
        return $path;
    }

    public function discard(?string $path): void
    {
        if ($path && preg_match('~\Aproduct-uploads/[a-f0-9]{32}\.(jpg|png|webp)\z~', $path)) {
            Storage::disk('local')->delete($path);
        }
    }

    public function show(string $file): StreamedResponse
    {
        $path = 'product-uploads/'.$file;
        abort_unless(Product::where('image_path', $path)->exists() && Storage::disk('local')->exists($path), 404);
        return Storage::disk('local')->response($path, null, [
            'Content-Type' => self::TYPES[pathinfo($file, PATHINFO_EXTENSION)],
            'Cache-Control' => 'no-cache',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
