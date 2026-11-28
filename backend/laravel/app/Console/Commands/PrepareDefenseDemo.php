<?php

namespace App\Console\Commands;

use App\Services\DefenseDemo;
use Illuminate\Console\Command;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class PrepareDefenseDemo extends Command
{
    protected $signature = 'grocerease:demo {--store= : Explicit demo store ID} {--scenario= : credits-practice-YYYY-MM-DD or credits-defense-2026-12-07 (legacy names supported)} {--dry-run : Preview without writes}';
    protected $description = 'Prepare one additive synthetic COP/subscription/worker demonstration; never calls payment or email providers';

    public function handle(DefenseDemo $demo): int
    {
        try {
            $store = filter_var($this->option('store'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
            if ($store === false) { $this->error('Specify an explicit positive --store ID.'); return self::FAILURE; }
            $result = $demo->run($store, (string) $this->option('scenario'), (bool) $this->option('dry-run'));
            $this->line(json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
            return self::SUCCESS;
        } catch (ValidationException $e) {
            $this->error(implode(' ', array_merge(...array_values($e->errors()))));
        } catch (HttpExceptionInterface $e) {
            $this->error($e->getMessage() ?: 'The demo preconditions were not met.');
        }
        return self::FAILURE;
    }
}
