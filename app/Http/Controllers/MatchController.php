<?php

namespace App\Http\Controllers;

use App\Http\Requests\MatchCommandRequest;
use App\Http\Requests\MatchReportRequest;
use App\Models\GameMatch;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as EmptyResponse;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The routes let in only those with a seat in the match.
 */
class MatchController extends Controller
{
    /** The page asks again when there are more. */
    private const MOST_TURNS = 1_000;

    /**
     * Show the world as the player sees it.
     */
    public function show(Request $request, GameMatch $match): Response
    {
        $reverb = config('broadcasting.connections.reverb');

        return Inertia::render('world', [
            'match' => [
                ...$match->only('id', 'seed', 'size'),
                'player' => $match->seatOf($request->user()),
                'socket' => [
                    'key' => $reverb['key'],
                    'host' => $reverb['options']['host'],
                    'port' => (int) $reverb['options']['port'],
                    'isSecure' => $reverb['options']['useTLS'],
                ],
            ],
        ]);
    }

    /**
     * List the turns after the last one that the page has.
     */
    public function turns(Request $request, GameMatch $match): JsonResponse
    {
        return response()->json([
            'last' => $match->lastTurn(),
            'turns' => $match->turns()
                ->where('number', '>', $request->integer('after'))
                ->orderBy('number')
                ->limit(self::MOST_TURNS)
                ->get(['number', 'commands']),
        ]);
    }

    /**
     * Let a command wait for the next turn.
     */
    public function command(MatchCommandRequest $request, GameMatch $match): EmptyResponse
    {
        $match->commands()->create([
            ...$request->validated(),
            'player' => $match->seatOf($request->user()),
        ]);

        return response()->noContent();
    }

    /**
     * Keep the hash of the player's browser after a tick. A page that is opened
     * again plays the match from the start, so it reports old ticks once more.
     */
    public function report(MatchReportRequest $request, GameMatch $match): EmptyResponse
    {
        $match->reports()->firstOrCreate(
            ['player' => $match->seatOf($request->user()), 'tick' => $request->validated('tick')],
            ['hash' => $request->validated('hash')],
        );

        return response()->noContent();
    }
}
