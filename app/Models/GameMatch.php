<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/**
 * Not `Match`, because that is a reserved word in PHP.
 *
 * @property int $id
 * @property int $seed
 * @property int $size
 */
#[Table('matches')]
#[Fillable(['seed', 'size'])]
class GameMatch extends Model
{
    /** @return BelongsToMany<User, $this> */
    public function players(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'match_seats', 'match_id')->withPivot('player');
    }

    /** @return HasMany<MatchCommand, $this> */
    public function commands(): HasMany
    {
        return $this->hasMany(MatchCommand::class, 'match_id');
    }

    /** @return HasMany<MatchTurn, $this> */
    public function turns(): HasMany
    {
        return $this->hasMany(MatchTurn::class, 'match_id');
    }

    /** @return HasMany<MatchReport, $this> */
    public function reports(): HasMany
    {
        return $this->hasMany(MatchReport::class, 'match_id');
    }

    /**
     * The number of the player in the engine, or null without a seat.
     */
    public function seatOf(User $user): ?int
    {
        $player = $this->players()->whereKey($user->id)->value('player');

        return $player === null ? null : (int) $player;
    }

    public function lastTurn(): int
    {
        return (int) $this->turns()->max('number');
    }

    /**
     * Puts the waiting commands in a new turn. One that arrives meanwhile was not
     * read here, so it keeps waiting. Only the holder of the match's lock may call this.
     */
    public function closeTurn(int $number): MatchTurn
    {
        $waiting = $this->commands()->orderBy('id')->get();

        return DB::transaction(function () use ($number, $waiting) {
            $turn = $this->turns()->create([
                'number' => $number,
                'commands' => $waiting->map->forTurn()->all(),
            ]);
            $this->commands()->whereKey($waiting->modelKeys())->delete();

            return $turn;
        });
    }
}
