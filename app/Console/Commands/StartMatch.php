<?php

namespace App\Console\Commands;

use App\Models\GameMatch;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class StartMatch extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'match:start
                {first : The email address of the first player}
                {second : The email address of the second player}
                {--size=128 : How many nodes the map has on each side: 128, 192 or 256}
                {--seed= : A whole number for everything that is random, or a random one}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Make a match between two accounts and print its address';

    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        $asked = Validator::make([
            'first' => $this->argument('first'),
            'second' => $this->argument('second'),
            'size' => $this->option('size'),
            'seed' => $this->option('seed') ?? random_int(0, 4294967295),
        ], [
            'first' => ['exists:users,email'],
            'second' => ['different:first', 'exists:users,email'],
            'size' => ['in:128,192,256'],
            'seed' => ['integer', 'between:0,4294967295'],
        ], [
            'exists' => 'There is no account with the address :input.',
        ]);

        if ($asked->fails()) {
            foreach ($asked->errors()->all() as $error) {
                $this->components->error($error);
            }

            return self::FAILURE;
        }

        ['first' => $first, 'second' => $second] = $asked->validated();
        $match = DB::transaction(function () use ($asked, $first, $second) {
            $match = GameMatch::create($asked->safe(['seed', 'size']));

            foreach ([$first, $second] as $player => $email) {
                $match->players()->attach(User::firstWhere('email', $email), ['player' => $player]);
            }

            return $match;
        });

        $this->line(route('match.show', $match));

        return self::SUCCESS;
    }
}
