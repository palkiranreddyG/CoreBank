import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly snackBar = inject(MatSnackBar);

  success(message: string, durationMs = 4000): void {
    this.snackBar.open(message, 'Dismiss', {
      duration: durationMs,
      panelClass: ['cb-snack-success'],
      horizontalPosition: 'right',
      verticalPosition: 'bottom',
    });
  }

  error(message: string, durationMs = 6000): void {
    this.snackBar.open(message, 'Dismiss', {
      duration: durationMs,
      panelClass: ['cb-snack-error'],
      horizontalPosition: 'right',
      verticalPosition: 'bottom',
    });
  }

  info(message: string, durationMs = 4000): void {
    this.snackBar.open(message, 'Dismiss', {
      duration: durationMs,
      panelClass: ['cb-snack-info'],
      horizontalPosition: 'right',
      verticalPosition: 'bottom',
    });
  }
}
