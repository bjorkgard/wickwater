<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * The two accounts of `npm run test:online`, which has a database of its own.
 */
class OnlineProofSeeder extends Seeder
{
    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        foreach (['first', 'second'] as $name) {
            User::factory()->create(['name' => $name, 'email' => "$name@example.com"]);
        }
    }
}
