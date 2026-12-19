import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { UserSession } from '@kontorfish/authentication/feature';

@Component({
  imports: [RouterOutlet, UserSession],
  selector: 'kf-root',
  templateUrl: './app.html',
})
export class App {}
