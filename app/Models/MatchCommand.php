<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\WithoutTimestamps;
use Illuminate\Database\Eloquent\Model;

/**
 * A command that waits for a turn.
 *
 * @property int $id
 * @property int $player
 * @property string $type
 * @property int $node
 * @property list<int>|null $steps
 * @property int|null $kind
 */
#[WithoutTimestamps]
#[Fillable(['player', 'type', 'node', 'steps', 'kind'])]
class MatchCommand extends Model
{
    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['steps' => 'array'];
    }

    /**
     * The command as the engine takes it. Its number is the id, which is never
     * used again and grows in the order in which commands came.
     *
     * @return array<string, mixed>
     */
    public function forTurn(): array
    {
        return array_filter([
            'player' => $this->player,
            'seq' => $this->id,
            'type' => $this->type,
            'node' => $this->node,
            'steps' => $this->steps,
            'kind' => $this->kind,
        ], fn ($value) => $value !== null);
    }
}
