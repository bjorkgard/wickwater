<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('matches', function (Blueprint $table) {
            $table->id();
            $table->unsignedInteger('seed');
            $table->unsignedSmallInteger('size');
            $table->timestamps();
        });

        Schema::create('match_seats', function (Blueprint $table) {
            $table->foreignId('match_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('player');
            $table->primary(['match_id', 'player']);
            $table->unique(['match_id', 'user_id']);
        });

        // Only the commands that wait for a turn.
        Schema::create('match_commands', function (Blueprint $table) {
            $table->id();
            $table->foreignId('match_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('player');
            $table->string('type');
            $table->unsignedInteger('node');
            $table->json('steps')->nullable();
            $table->unsignedTinyInteger('kind')->nullable();
        });

        Schema::create('match_turns', function (Blueprint $table) {
            $table->id();
            $table->foreignId('match_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('number');
            $table->json('commands');
            $table->unique(['match_id', 'number']);
        });

        Schema::create('match_reports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('match_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('player');
            $table->unsignedInteger('tick');
            $table->unsignedInteger('hash');
            $table->unique(['match_id', 'player', 'tick']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('match_reports');
        Schema::dropIfExists('match_turns');
        Schema::dropIfExists('match_commands');
        Schema::dropIfExists('match_seats');
        Schema::dropIfExists('matches');
    }
};
