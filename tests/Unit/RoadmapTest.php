<?php

$root = dirname(__DIR__, 2);

test('the README roadmap matches TODO.md', function () use ($root) {
    preg_match_all('/^## (\d+\.\d+\.\d+ [^\n]+)$(.*?)(?=^## |\z)/ms', file_get_contents("$root/TODO.md"), $milestones, PREG_SET_ORDER);
    // Find candidate lines loosely, so a badly written one fails instead of being skipped.
    preg_match_all('/^[ \t]*(?:[-*+]|\d+\.)[ \t]+(?:\[[^\]\n]{0,2}\](?!\()|[*_]*v?\d+\.\d+\.\d+).*$/m', file_get_contents("$root/README.md"), $candidates);
    $readme = array_map(
        fn (string $line) => preg_match('/^- \[.\] \*\*\d+\.\d+\.\d+ .*?\*\* \(\d+ of \d+\)/', $line, $strict) ? $strict[0] : $line,
        $candidates[0],
    );

    $expected = array_map(function (array $milestone) {
        // Any list line with a task number near its start is meant as a task.
        preg_match_all('/^[ \t]*(?:[-*+]|\d+\.)[ \t]+[^\n]{0,10}?\d+\.\d+\.\d+.*$/m', $milestone[2], $tasks);

        foreach ($tasks[0] as $task) {
            expect($task)->toMatch('/^- \[[ x]\] \*\*\d+\.\d+\.\d+\*\* /', "TODO.md task line must look like \"- [ ] **1.2.3** ...\": $task");
        }

        $total = count($tasks[0]);
        $done = count(preg_grep('/^- \[x\]/', $tasks[0]));
        $box = $total > 0 && $done === $total ? 'x' : ' ';

        return "- [$box] **{$milestone[1]}** ($done of $total)";
    }, $milestones);

    expect($expected)->not->toBeEmpty();

    foreach ($expected as $i => $line) {
        expect($readme[$i] ?? null)->toBe($line, "Milestone {$milestones[$i][1]}: README.md needs the line \"$line\".");
    }

    expect(array_slice($readme, count($expected)))->toBe([], 'README.md has milestone lines that TODO.md does not have.');
});

test('every local image and link in the README exists', function () use ($root) {
    preg_match_all('/\]\(([^)\s]+)|(?:src|href)="([^"]+)"/', file_get_contents("$root/README.md"), $matches, PREG_SET_ORDER);

    $targets = array_filter(
        array_map(fn (array $match) => $match[2] ?? $match[1], $matches),
        fn (string $target) => ! preg_match('/^(https?:|mailto:|#)/', $target),
    );

    expect($targets)->not->toBeEmpty();

    foreach ($targets as $target) {
        expect(file_exists("$root/".strtok($target, '#')))->toBeTrue("README.md points to a missing file: $target");
    }
});
