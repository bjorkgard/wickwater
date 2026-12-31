<?php

namespace App\Events;

use App\Models\MatchTurn;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Contracts\Broadcasting\ShouldRescue;

/**
 * A failure is reported and does not stop the match, because browsers ask for
 * the turns that they miss.
 */
class TurnClosed implements ShouldBroadcastNow, ShouldRescue
{
    /** Reverb takes 10,000 bytes with the headers and the name of the event. */
    private const MOST_BYTES = 9_000;

    public function __construct(public MatchTurn $turn) {}

    public function broadcastOn(): PrivateChannel
    {
        return new PrivateChannel("match.{$this->turn->match_id}");
    }

    /**
     * Get the data to broadcast. A large turn is announced only by its number.
     *
     * @return array<string, mixed>
     */
    public function broadcastWith(): array
    {
        $turn = $this->turn->only('number', 'commands');

        // Encoded twice, as it is sent: a message inside a message.
        return strlen((string) json_encode(json_encode($turn))) > self::MOST_BYTES
            ? ['number' => $this->turn->number]
            : $turn;
    }
}
