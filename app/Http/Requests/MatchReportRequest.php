<?php

namespace App\Http\Requests;

use App\Models\GameMatch;
use Illuminate\Container\Attributes\RouteParameter;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class MatchReportRequest extends FormRequest
{
    /**
     * Get the validation rules that apply to the request. The page reports every
     * 600 ticks, and there are 2 in each turn.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(#[RouteParameter('match')] GameMatch $match): array
    {
        return [
            'tick' => ['required', 'integer:strict', 'min:600', 'multiple_of:600', 'max:'.$match->lastTurn() * 2],
            'hash' => ['required', 'integer:strict', 'between:0,4294967295'],
        ];
    }
}
