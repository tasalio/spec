Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('boom', function () {
    \Sentry\configureScope(fn (\Sentry\State\Scope $scope) => $scope->setUser(['id' => 'user_laravel_1']));
    \Sentry\addBreadcrumb(new \Sentry\Breadcrumb(\Sentry\Breadcrumb::LEVEL_INFO, \Sentry\Breadcrumb::TYPE_DEFAULT, 'test', 'before the throw (laravel)'));
    throw new \RuntimeException('sentry-laravel compat: real throw');
});
