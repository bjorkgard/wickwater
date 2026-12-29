<?php

namespace Tests\Feature;

use Tests\TestCase;

class WorldTest extends TestCase
{
    public function test_guests_can_open_the_world()
    {
        $response = $this->get('/world');
        $response->assertOk();
    }
}
