<?php

use App\Http\Controllers\MatchController;
use Illuminate\Support\Facades\Route;

Route::inertia('/', 'welcome')->name('home');
Route::inertia('world', 'world')->name('world');

Route::middleware(['auth', 'verified'])->group(function () {
    Route::inertia('dashboard', 'dashboard')->name('dashboard');
});

Route::middleware(['auth', 'verified', 'can:play,match'])
    ->controller(MatchController::class)
    ->prefix('match/{match}')
    ->name('match.')
    ->group(function () {
        Route::get('/', 'show')->name('show');
        Route::get('turns', 'turns')->name('turns');
        Route::post('commands', 'command')->name('command');
        Route::post('reports', 'report')->name('report');
    });

require __DIR__.'/settings.php';
