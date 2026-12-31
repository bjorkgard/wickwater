<?php

namespace Tests\Feature;

use App\Console\Commands\RunMatch;
use App\Events\TurnClosed;
use App\Models\GameMatch;
use App\Models\MatchTurn;
use App\Models\User;
use Illuminate\Broadcasting\Broadcasters\NullBroadcaster;
use Illuminate\Broadcasting\BroadcastException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Sleep;
use Inertia\Testing\AssertableInertia;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class MatchTest extends TestCase
{
    use RefreshDatabase;

    private User $first;

    private User $second;

    private GameMatch $match;

    protected function setUp(): void
    {
        parent::setUp();

        Sleep::fake(syncWithCarbon: true);
        $this->freezeTime();

        [$this->first, $this->second] = User::factory(2)->create()->all();
        $this->artisan('match:start', [
            'first' => $this->first->email,
            'second' => $this->second->email,
            '--seed' => 77,
        ])->assertSuccessful();
        $this->match = GameMatch::sole();
    }

    private function play(int $turns): void
    {
        $this->artisan('match:run', ['match' => $this->match->id, '--turns' => $turns])->assertSuccessful();
    }

    /** @param  array<string, mixed>  $command */
    private function order(User $user, array $command): void
    {
        $this->actingAs($user)
            ->postJson(route('match.command', $this->match), $command)
            ->assertNoContent();
    }

    /** @return list<array{number: int, commands: list<array<string, mixed>>}> */
    private function turns(int $after = 0): array
    {
        return $this->actingAs($this->first)
            ->getJson(route('match.turns', [$this->match, 'after' => $after]))
            ->assertOk()
            ->json('turns');
    }

    public function test_starting_a_match_gives_each_account_a_seat_and_prints_the_address()
    {
        $this->assertSame([77, 128], [$this->match->seed, $this->match->size]);
        $this->assertSame(0, $this->match->seatOf($this->first));
        $this->assertSame(1, $this->match->seatOf($this->second));

        $this->artisan('match:start', [
            'first' => $this->second->email,
            'second' => $this->first->email,
            '--size' => 256,
        ])->expectsOutputToContain(route('match.show', $this->match->id + 1))->assertSuccessful();

        $match = GameMatch::latest('id')->first();
        $this->assertSame(256, $match->size);
        $this->assertSame(0, $match->seatOf($this->second));
    }

    #[DataProvider('impossibleMatches')]
    public function test_an_impossible_match_is_not_started(array $changes, string $message)
    {
        $this->artisan('match:start', [
            'first' => $this->first->email,
            'second' => $this->second->email,
            ...array_map(fn ($value) => $value === 'FIRST' ? $this->first->email : $value, $changes),
        ])->expectsOutputToContain($message)->assertFailed();

        $this->assertSame(1, GameMatch::count());
    }

    public static function impossibleMatches(): array
    {
        return [
            'unknown account' => [['second' => 'nobody@example.com'], 'nobody@example.com'],
            'one account twice' => [['second' => 'FIRST'], 'different'],
            'unknown size' => [['--size' => 100], 'size'],
            'seed too large' => [['--seed' => 2 ** 32], 'seed'],
            'seed in words' => [['--seed' => 'abc'], 'seed'],
        ];
    }

    public function test_the_page_opens_with_the_seat_of_the_account()
    {
        foreach ([$this->first, $this->second] as $player => $user) {
            $this->actingAs($user)->get(route('match.show', $this->match))->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('world')
                    ->where('match.id', $this->match->id)
                    ->where('match.seed', 77)
                    ->where('match.size', 128)
                    ->where('match.player', $player)
                    ->has('match.socket', 4)
                    ->missing('match.socket.secret'),
            );
        }
    }

    public function test_everything_about_a_match_is_closed_to_others()
    {
        $command = ['type' => 'mark', 'node' => 1];
        $report = ['tick' => 600, 'hash' => 1];
        $requests = [
            ['GET', route('match.show', $this->match), []],
            ['GET', route('match.turns', $this->match), []],
            ['POST', route('match.command', $this->match), $command],
            ['POST', route('match.report', $this->match), $report],
        ];

        foreach ($requests as [$method, $url, $data]) {
            $this->call($method, $url, $data)->assertRedirect(route('login'));
            $this->json($method, $url, $data)->assertUnauthorized();
        }

        $this->actingAs(User::factory()->create());

        foreach ($requests as [$method, $url, $data]) {
            $this->call($method, $url, $data)->assertForbidden();
        }

        $this->assertSame(0, $this->match->commands()->count() + $this->match->reports()->count());
    }

    public function test_only_players_may_listen_to_the_channel()
    {
        config([
            'broadcasting.default' => 'reverb',
            'broadcasting.connections.reverb.key' => 'key',
            'broadcasting.connections.reverb.secret' => 'secret',
            'broadcasting.connections.reverb.app_id' => 'id',
        ]);
        // Channels belong to the connection that was in use when they were read.
        require base_path('routes/channels.php');
        $listen = fn () => $this->postJson('/broadcasting/auth', [
            'socket_id' => '1.1',
            'channel_name' => "private-match.{$this->match->id}",
        ]);

        $listen()->assertForbidden();
        $this->actingAs(User::factory()->create());
        $listen()->assertForbidden();
        $this->actingAs($this->second);
        $listen()->assertOk()->assertJsonStructure(['auth']);
    }

    public function test_a_turn_holds_the_waiting_commands_in_the_order_they_came()
    {
        // The player in the request is ignored.
        $this->order($this->second, ['type' => 'flag', 'node' => 5, 'player' => 0]);
        $this->order($this->first, ['type' => 'road', 'node' => 6, 'steps' => [1, 6]]);
        $this->order($this->second, ['type' => 'send', 'node' => 7, 'kind' => 0]);
        $this->play(2);
        $this->order($this->first, ['type' => 'mark', 'node' => 128 * 128 - 1]);
        $this->play(1);

        $turns = $this->turns();
        $this->assertSame([1, 2, 3], array_column($turns, 'number'));
        $this->assertSame([3, 0, 1], array_map(fn ($turn) => count($turn['commands']), $turns));

        $commands = array_merge(...array_column($turns, 'commands'));
        $seqs = array_column($commands, 'seq');
        $this->assertSame($seqs, array_values(array_unique($seqs)));
        $this->assertSame($seqs, collect($seqs)->sort()->values()->all());
        $this->assertEquals([
            ['player' => 1, 'type' => 'flag', 'node' => 5],
            ['player' => 0, 'type' => 'road', 'node' => 6, 'steps' => [1, 6]],
            ['player' => 1, 'type' => 'send', 'node' => 7, 'kind' => 0],
            ['player' => 0, 'type' => 'mark', 'node' => 16383],
        ], array_map(fn ($command) => array_diff_key($command, ['seq' => 0]), $commands));

        $this->assertSame([3], array_column($this->turns(after: 2), 'number'));
        $this->assertSame([], $this->turns(after: 3));
    }

    public function test_a_long_list_of_turns_comes_in_parts()
    {
        MatchTurn::insert(array_map(
            fn (int $number) => ['match_id' => $this->match->id, 'number' => $number, 'commands' => '[]'],
            range(1, 1002),
        ));

        $this->actingAs($this->first)->getJson(route('match.turns', $this->match))
            ->assertJsonCount(1000, 'turns')
            ->assertJsonPath('last', 1002);
        $this->assertSame([1001, 1002], array_column($this->turns(after: 1000), 'number'));
    }

    public function test_a_command_that_arrives_while_a_turn_closes_is_in_the_next_one()
    {
        $this->order($this->first, ['type' => 'mark', 'node' => 1]);
        MatchTurn::creating(function (MatchTurn $turn) {
            if ($turn->number === 1) {
                $this->order($this->second, ['type' => 'mark', 'node' => 2]);
            }
        });

        $this->play(3);

        $this->assertSame([[1], [2], []], array_map(
            fn ($turn) => array_column($turn['commands'], 'node'),
            $this->turns(),
        ));
    }

    #[DataProvider('badCommands')]
    public function test_a_command_with_a_bad_shape_is_refused(array $command, string $field)
    {
        $this->actingAs($this->first)
            ->postJson(route('match.command', $this->match), $command)
            ->assertJsonValidationErrorFor($field);
        $this->assertSame(0, $this->match->commands()->count());
    }

    public static function badCommands(): array
    {
        $road = ['type' => 'road', 'node' => 1];
        $send = ['type' => 'send', 'node' => 1];

        return [
            'no type' => [['node' => 1], 'type'],
            'unknown type' => [['type' => 'cheat', 'node' => 1], 'type'],
            'no node' => [['type' => 'mark'], 'node'],
            'node below the map' => [['type' => 'mark', 'node' => -1], 'node'],
            'node past the map' => [['type' => 'mark', 'node' => 128 * 128], 'node'],
            'node in words' => [['type' => 'mark', 'node' => '1'], 'node'],
            'broken node' => [['type' => 'mark', 'node' => 1.5], 'node'],
            'road without steps' => [$road, 'steps'],
            'steps by name' => [[...$road, 'steps' => ['a' => 1]], 'steps'],
            'too many steps' => [[...$road, 'steps' => array_fill(0, 101, 1)], 'steps'],
            'no such direction' => [[...$road, 'steps' => [1, 7]], 'steps.1'],
            'direction zero' => [[...$road, 'steps' => [0]], 'steps.0'],
            'direction in words' => [[...$road, 'steps' => ['1']], 'steps.0'],
            'steps without a road' => [['type' => 'mark', 'node' => 1, 'steps' => [1]], 'steps'],
            'nothing to send' => [$send, 'kind'],
            'people cannot be sent' => [[...$send, 'kind' => 31], 'kind'],
            'kind below the list' => [[...$send, 'kind' => -1], 'kind'],
            'kind without sending' => [['type' => 'mark', 'node' => 1, 'kind' => 1], 'kind'],
        ];
    }

    public function test_the_longest_road_is_taken_and_a_huge_request_is_not()
    {
        $road = ['type' => 'road', 'node' => 1, 'steps' => array_fill(0, 100, 6)];
        $this->order($this->first, $road);

        $this->actingAs($this->first)
            ->postJson(route('match.command', $this->match), [...$road, 'more' => str_repeat('x', 2000)])
            ->assertStatus(413);
        $this->assertSame(1, $this->match->commands()->count());
    }

    public function test_the_limits_are_those_of_the_engine()
    {
        $source = fn (string $file) => file_get_contents(resource_path("js/game/sim/$file.ts"));
        preg_match('/COMMAND_TYPES = \[(.*?)\]/s', $source('engine'), $types);
        preg_match_all("/'(\w+)'/", $types[1], $types);
        preg_match('/GOODS = \{(.*?)\}/s', $source('goods'), $goods);
        preg_match('/LONGEST_ROAD = (\d+)/', $source('roads'), $longest);

        foreach ($types[1] as $type) {
            $this->order($this->first, ['type' => $type, 'node' => 1, ...match ($type) {
                'road' => ['steps' => array_fill(0, (int) $longest[1], 1)],
                'send' => ['kind' => substr_count($goods[1], ':') - 1],
                default => [],
            }]);
        }

        $this->assertCount(6, $types[1]);
    }

    public function test_turns_close_every_200_ms_however_long_each_takes()
    {
        $start = now();
        $closed = [];
        Event::listen(function (TurnClosed $event) use ($start, &$closed) {
            $closed[] = (int) $start->diffInMilliseconds(now());
            // The third takes longer than a turn, so the next ones come sooner.
            $this->travel($event->turn->number === 3 ? 450 : 30)->milliseconds();
        });

        $this->play(7);

        $this->assertSame([200, 400, 600, 1050, 1080, 1200, 1400], $closed);
    }

    public function test_a_second_run_of_a_match_stops_at_once()
    {
        $lock = Cache::lock(RunMatch::lockName($this->match), 10);
        $lock->get();

        $this->artisan('match:run', ['match' => $this->match->id, '--turns' => 1])
            ->expectsOutputToContain('already running')
            ->assertFailed();
        $this->assertSame(0, $this->match->lastTurn());

        $lock->release();
        $this->play(1);
        // It gives its own lock back.
        $this->play(1);
        $this->assertSame(2, $this->match->lastTurn());
    }

    public function test_a_long_run_keeps_its_lock_and_stops_when_it_has_lost_it()
    {
        Event::listen(function (TurnClosed $event) {
            if ($event->turn->number === 200) {
                $this->assertFalse(Cache::lock(RunMatch::lockName($this->match), 10)->get());
                Cache::lock(RunMatch::lockName($this->match))->forceRelease();
            }
        });

        $this->artisan('match:run', ['match' => $this->match->id, '--turns' => 400])
            ->expectsOutputToContain('lost')
            ->assertFailed();
        $this->assertLessThan(220, $this->match->lastTurn());
    }

    public function test_a_match_keeps_its_lock_when_every_broadcast_takes_the_longest_time()
    {
        $this->assertSame(1, config('broadcasting.connections.reverb.options.timeout'));
        Event::listen(fn (TurnClosed $event) => $this->travel(1100)->milliseconds());

        $this->play(25);

        $this->assertSame(25, $this->match->lastTurn());
    }

    public function test_a_failed_broadcast_does_not_stop_the_match()
    {
        Exceptions::fake();
        config([
            'broadcasting.default' => 'reverb',
            'broadcasting.connections.reverb.key' => 'key',
            'broadcasting.connections.reverb.secret' => 'secret',
            'broadcasting.connections.reverb.app_id' => 'id',
            // Nobody listens there.
            'broadcasting.connections.reverb.options' => ['host' => '127.0.0.1', 'port' => 1, 'scheme' => 'http', 'useTLS' => false],
        ]);

        $this->order($this->first, ['type' => 'mark', 'node' => 1]);
        $this->play(2);

        Exceptions::assertReportedCount(2);
        Exceptions::assertReported(BroadcastException::class);
        $this->assertSame([1, 0], array_map(fn ($turn) => count($turn['commands']), $this->turns()));
    }

    public function test_a_reverb_that_never_answers_costs_a_turn_about_a_second()
    {
        Exceptions::fake();
        // Never accepted: the system takes the connection and nobody answers.
        $server = stream_socket_server('tcp://127.0.0.1:0');
        config([
            'broadcasting.default' => 'reverb',
            'broadcasting.connections.reverb.key' => 'key',
            'broadcasting.connections.reverb.secret' => 'secret',
            'broadcasting.connections.reverb.app_id' => 'id',
            // One by one, so that the project's own limit stays.
            'broadcasting.connections.reverb.options.host' => '127.0.0.1',
            'broadcasting.connections.reverb.options.port' => (int) substr(strrchr(stream_socket_get_name($server, false), ':'), 1),
            'broadcasting.connections.reverb.options.scheme' => 'http',
            'broadcasting.connections.reverb.options.useTLS' => false,
        ]);
        // Real time: the test clock does not move while a request waits.
        $start = hrtime(true);

        $this->play(1);

        $this->assertLessThan(3, (hrtime(true) - $start) / 1e9);
        Exceptions::assertReportedCount(1);
        Exceptions::assertReported(BroadcastException::class);
        $this->assertSame(1, $this->match->lastTurn());
    }

    public function test_each_turn_is_broadcast_and_a_large_one_only_by_number()
    {
        $spy = new class extends NullBroadcaster
        {
            /** @var list<array{string, string, array<string, mixed>}> */
            public array $sent = [];

            public function broadcast(array $channels, $event, array $payload = [])
            {
                $this->sent[] = [(string) $channels[0], $event, $payload];
            }
        };
        Broadcast::extend('spy', fn () => $spy);
        config(['broadcasting.default' => 'spy', 'broadcasting.connections.spy' => ['driver' => 'spy']]);

        $this->order($this->second, ['type' => 'mark', 'node' => 3]);
        $this->play(1);

        foreach (range(1, 40) as $ignored) {
            $this->order($this->first, ['type' => 'road', 'node' => 1, 'steps' => array_fill(0, 100, 6)]);
        }

        $this->play(1);

        [[$channel, $event, $small], [, , $large]] = $spy->sent;
        $this->assertSame("private-match.{$this->match->id}", $channel);
        $this->assertSame(TurnClosed::class, $event);
        $this->assertSame(1, $small['number']);
        $this->assertSame(3, $small['commands'][0]['node']);
        $this->assertSame(['number' => 2], array_diff_key($large, ['socket' => null]));
        $this->assertCount(40, $this->turns(after: 1)[0]['commands']);
    }

    public function test_reports_are_kept_for_each_player_and_the_first_one_counts()
    {
        MatchTurn::insert(['match_id' => $this->match->id, 'number' => 300, 'commands' => '[]']);
        $report = fn (User $user, mixed $tick, mixed $hash) => $this->actingAs($user)
            ->postJson(route('match.report', $this->match), ['tick' => $tick, 'hash' => $hash]);

        $report($this->first, 600, 4294967295)->assertNoContent();
        $report($this->second, 600, 5)->assertNoContent();
        $report($this->first, 600, 6)->assertNoContent();

        $report($this->first, 0, 1)->assertJsonValidationErrorFor('tick');
        $report($this->first, 601, 1)->assertJsonValidationErrorFor('tick');
        // Its turns have not been closed yet.
        $report($this->first, 1200, 1)->assertJsonValidationErrorFor('tick');
        $report($this->first, 600, 2 ** 32)->assertJsonValidationErrorFor('hash');
        $report($this->first, 600, -1)->assertJsonValidationErrorFor('hash');

        $this->assertEquals(
            [[0, 600, 4294967295], [1, 600, 5]],
            $this->match->reports()->orderBy('player')->get()->map(fn ($row) => [$row->player, $row->tick, $row->hash])->all(),
        );
    }
}
