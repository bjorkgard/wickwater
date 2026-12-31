<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\WithoutTimestamps;
use Illuminate\Database\Eloquent\Model;

/**
 * The hash that the browser of a player had after a tick.
 *
 * @property int $player
 * @property int $tick
 * @property int $hash
 */
#[WithoutTimestamps]
#[Fillable(['player', 'tick', 'hash'])]
class MatchReport extends Model {}
