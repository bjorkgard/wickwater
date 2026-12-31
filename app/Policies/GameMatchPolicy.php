<?php

namespace App\Policies;

use App\Models\GameMatch;
use App\Models\User;

class GameMatchPolicy
{
    /**
     * Determine whether the user has a seat in the match.
     */
    public function play(User $user, GameMatch $match): bool
    {
        return $match->seatOf($user) !== null;
    }
}
