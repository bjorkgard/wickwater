<?php

use App\Models\GameMatch;
use App\Models\User;
use Illuminate\Support\Facades\Broadcast;

Broadcast::channel('App.Models.User.{id}', function ($user, $id) {
    return (string) $user->id === (string) $id;
});

Broadcast::channel('match.{match}', fn (User $user, GameMatch $match) => $user->can('play', $match));
