import { Component, OnInit, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

export interface PingResponse {
  status: string;
  service: string;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    CommonModule,
    MatButtonModule,
    MatCardModule,
    MatProgressSpinnerModule
  ],
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss']
})
export class HomeComponent implements OnInit {
  private readonly http = inject(HttpClient);

  readonly pingData = signal<PingResponse | null>(null);
  readonly correlationId = signal<string | null>(null);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.checkHealth();
  }

  checkHealth(): void {
    this.loading.set(true);
    this.error.set(null);

    this.http.get<PingResponse>('/api/v1/ping', { observe: 'response' }).subscribe({
      next: (response) => {
        this.pingData.set(response.body);
        this.correlationId.set(response.headers.get('X-Correlation-Id'));
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err.message || 'Failed to connect to CoreBank backend service.');
        this.loading.set(false);
      }
    });
  }
}

