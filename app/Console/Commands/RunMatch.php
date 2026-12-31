<?php

namespace App\Console\Commands;

use App\Events\TurnClosed;
use App\Models\GameMatch;
use Illuminate\Cache\Lock;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Sleep;

class RunMatch extends Command
{
    private const MS_PER_TURN = 200;

    /** After a crash, this many seconds pass before the match can run again. */
    private const LOCK_SECONDS = 10;

    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'match:run
                {match : The number of the match}
                {--turns= : How many turns to close, or it runs until it is stopped}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Close a turn of the match every 200 ms';

    private bool $isStopped = false;

    public static function lockName(GameMatch $match): string
    {
        return "match:{$match->id}:run";
    }

    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        $match = GameMatch::find($this->argument('match'));
        $turns = $this->option('turns') ?? PHP_INT_MAX;

        if (! $match || filter_var($turns, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) === false) {
            $this->components->error($match ? 'The number of turns must be a whole number above 0.' : 'There is no such match.');

            return self::FAILURE;
        }

        $lock = Cache::lock(self::lockName($match), self::LOCK_SECONDS);

        // The interface knows no `refresh`; every lock of Laravel has it.
        if (! $lock instanceof Lock || ! $lock->get()) {
            $this->components->error("Match {$match->id} is already running.");

            return self::FAILURE;
        }

        $this->trap([SIGINT, SIGTERM], function (): void {
            $this->isStopped = true;
        });

        try {
            $last = $match->lastTurn();
            $start = now();

            for ($closed = 1; $closed <= $turns && ! $this->isStopped; $closed++) {
                // Counted from the start, so what a turn costs does not add up.
                Sleep::until($start->addMilliseconds($closed * self::MS_PER_TURN));
                event(new TurnClosed($match->closeTurn($last + $closed)));

                if (! $lock->refresh(self::LOCK_SECONDS)) {
                    $this->components->error("Match {$match->id} has lost its lock.");

                    return self::FAILURE;
                }
            }
        } finally {
            $lock->release();
        }

        return self::SUCCESS;
    }
}
