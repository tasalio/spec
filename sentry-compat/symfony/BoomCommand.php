<?php

namespace App\Command;

use Sentry\Breadcrumb;
use Sentry\State\Scope;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use function Sentry\addBreadcrumb;
use function Sentry\configureScope;

#[AsCommand(name: 'app:boom')]
class BoomCommand extends Command
{
    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        configureScope(fn (Scope $scope) => $scope->setUser(['id' => 'user_symfony_1']));
        addBreadcrumb(new Breadcrumb(Breadcrumb::LEVEL_INFO, Breadcrumb::TYPE_DEFAULT, 'test', 'before the throw (symfony)'));
        throw new \RuntimeException('sentry-symfony compat: real throw');
    }
}
