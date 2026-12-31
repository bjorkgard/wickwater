<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\WithoutTimestamps;
use Illuminate\Database\Eloquent\Model;

/**
 * What every browser simulates next. It is never changed.
 *
 * @property int $match_id
 * @property int $number
 * @property list<array<string, mixed>> $commands
 */
#[WithoutTimestamps]
#[Fillable(['number', 'commands'])]
class MatchTurn extends Model
{
    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['commands' => 'array'];
    }
}
