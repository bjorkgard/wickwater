<?php

namespace App\Http\Requests;

use App\Models\GameMatch;
use Illuminate\Container\Attributes\RouteParameter;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Checks only the shape of a command. The engine checks the rules of the game.
 */
class MatchCommandRequest extends FormRequest
{
    /** The longest road needs about 260. */
    private const MOST_BYTES = 1_000;

    /**
     * Prepare the data for validation.
     */
    protected function prepareForValidation(): void
    {
        abort_if(strlen($this->getContent()) > self::MOST_BYTES, 413);
    }

    /**
     * Get the validation rules that apply to the request. The limits are those of
     * the engine: `COMMAND_TYPES`, `LONGEST_ROAD` and the number of `GOODS`.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(#[RouteParameter('match')] GameMatch $match): array
    {
        return [
            'type' => ['required', 'string', 'in:mark,flag,unflag,road,unroad,send'],
            'node' => ['required', 'integer:strict', 'min:0', 'max:'.($match->size ** 2 - 1)],
            'steps' => ['required_if:type,road', 'prohibited_unless:type,road', 'list', 'max:100'],
            'steps.*' => ['integer:strict', 'between:1,6'],
            'kind' => ['required_if:type,send', 'prohibited_unless:type,send', 'integer:strict', 'between:0,30'],
        ];
    }
}
